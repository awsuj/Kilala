//
//  SessionManager.swift
//  Kilala
//
//  Persists the active JWT token in the iOS Keychain and non-sensitive
//  user/profile metadata in UserDefaults so both Business and Cardholder
//  sessions survive app restarts.
//

import Combine
import Foundation
import Security

private enum KeychainSecureStore {
    private static let service = Bundle.main.bundleIdentifier ?? "com.kilala.ios"

    static func saveData(_ data: Data, account: String) {
        let baseQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]

        let attributesToUpdate: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]

        let updateStatus = SecItemUpdate(baseQuery as CFDictionary, attributesToUpdate as CFDictionary)
        if updateStatus == errSecSuccess {
            return
        }

        if updateStatus != errSecItemNotFound {
            SecItemDelete(baseQuery as CFDictionary)
        }

        var addQuery = baseQuery
        addQuery[kSecValueData as String] = data
        addQuery[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(addQuery as CFDictionary, nil)
    }

    static func loadData(account: String) -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess, let data = result as? Data, !data.isEmpty else {
            return nil
        }
        return data
    }

    static func delete(account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }

    static func saveString(_ value: String, account: String) {
        guard let data = value.data(using: .utf8) else { return }
        saveData(data, account: account)
    }

    static func loadString(account: String) -> String? {
        guard let data = loadData(account: account),
              let value = String(data: data, encoding: .utf8),
              !value.isEmpty else {
            return nil
        }
        return value
    }

    static func saveCodable<T: Encodable>(_ value: T, account: String) {
        if let data = try? JSONEncoder().encode(value) {
            saveData(data, account: account)
        }
    }

    static func loadCodable<T: Decodable>(_ type: T.Type, account: String) -> T? {
        guard let data = loadData(account: account) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }
}

@MainActor
final class SessionManager: ObservableObject {
    static let shared = SessionManager()

    @Published private(set) var session: LoginResponse?

    private enum KeychainAccount {
        static let jwt = "kilala.auth.jwt"
        static let user = "kilala.session.user"
        static let businessProfile = "kilala.session.businessProfile"
        static let cardholderProfile = "kilala.session.cardholderProfile"
    }

    private enum LegacyDefaultsKey {
        static let user = "kilala.session.user"
        static let businessProfile = "kilala.session.businessProfile"
        static let cardholderProfile = "kilala.session.cardholderProfile"
    }

    private let defaults: UserDefaults
    private var needsLaunchRefresh = false

    private init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        restoreSession()
    }

    // MARK: - Restore on Launch

    private func restoreSession() {
        migrateLegacyDefaultsToKeychainIfNeeded()

        let savedToken = KeychainSecureStore.loadString(account: KeychainAccount.jwt)
        let savedUser: User? = KeychainSecureStore.loadCodable(User.self, account: KeychainAccount.user)

        guard let token = savedToken, !token.isEmpty, let user = savedUser else {
            // Clean up any partial/orphaned state without overwriting an unrelated fresh install
            if savedToken != nil || savedUser != nil {
                clearPersistedStorage()
            }
            self.session = nil
            self.needsLaunchRefresh = false
            return
        }

        let cachedBusinessProfile = KeychainSecureStore.loadCodable(
            BusinessProfile.self,
            account: KeychainAccount.businessProfile
        )
        let cachedCardholderProfile = KeychainSecureStore.loadCodable(
            CardholderProfile.self,
            account: KeychainAccount.cardholderProfile
        )

        APIService.shared.authToken = token
        APIService.shared.currentUserEmail = user.email
        APIService.shared.currentBusinessProfile = user.role == .business ? cachedBusinessProfile : nil
        APIService.shared.currentCardholderProfile = user.role == .cardholder ? cachedCardholderProfile : nil

        self.session = LoginResponse(
            message: "Session restored",
            token: token,
            user: user
        )
        self.needsLaunchRefresh = true
    }

    /// Migrates any legacy UserDefaults-stored session metadata into Keychain and removes plaintext copies.
    private func migrateLegacyDefaultsToKeychainIfNeeded() {
        if let legacyUserData = defaults.data(forKey: LegacyDefaultsKey.user) {
            if KeychainSecureStore.loadData(account: KeychainAccount.user) == nil {
                KeychainSecureStore.saveData(legacyUserData, account: KeychainAccount.user)
            }
            defaults.removeObject(forKey: LegacyDefaultsKey.user)
        }
        if let legacyBizData = defaults.data(forKey: LegacyDefaultsKey.businessProfile) {
            if KeychainSecureStore.loadData(account: KeychainAccount.businessProfile) == nil {
                KeychainSecureStore.saveData(legacyBizData, account: KeychainAccount.businessProfile)
            }
            defaults.removeObject(forKey: LegacyDefaultsKey.businessProfile)
        }
        if let legacyCardData = defaults.data(forKey: LegacyDefaultsKey.cardholderProfile) {
            if KeychainSecureStore.loadData(account: KeychainAccount.cardholderProfile) == nil {
                KeychainSecureStore.saveData(legacyCardData, account: KeychainAccount.cardholderProfile)
            }
            defaults.removeObject(forKey: LegacyDefaultsKey.cardholderProfile)
        }
    }

    // MARK: - Persist Session

    func saveSession(
        _ loginResponse: LoginResponse,
        businessProfile: BusinessProfile? = nil,
        cardholderProfile: CardholderProfile? = nil
    ) {
        KeychainSecureStore.saveString(loginResponse.token, account: KeychainAccount.jwt)
        KeychainSecureStore.saveCodable(loginResponse.user, account: KeychainAccount.user)
        purgeLegacyUserDefaults()

        switch loginResponse.user.role {
        case .business:
            let resolvedProfile = businessProfile ?? APIService.shared.currentBusinessProfile
            if let resolvedProfile {
                KeychainSecureStore.saveCodable(resolvedProfile, account: KeychainAccount.businessProfile)
            } else {
                KeychainSecureStore.delete(account: KeychainAccount.businessProfile)
            }
            KeychainSecureStore.delete(account: KeychainAccount.cardholderProfile)
            APIService.shared.currentBusinessProfile = resolvedProfile
            APIService.shared.currentCardholderProfile = nil

        case .cardholder:
            let resolvedProfile = cardholderProfile ?? APIService.shared.currentCardholderProfile
            if let resolvedProfile {
                KeychainSecureStore.saveCodable(resolvedProfile, account: KeychainAccount.cardholderProfile)
            } else {
                KeychainSecureStore.delete(account: KeychainAccount.cardholderProfile)
            }
            KeychainSecureStore.delete(account: KeychainAccount.businessProfile)
            APIService.shared.currentCardholderProfile = resolvedProfile
            APIService.shared.currentBusinessProfile = nil

        case .lguAdmin, .superAdmin:
            KeychainSecureStore.delete(account: KeychainAccount.businessProfile)
            KeychainSecureStore.delete(account: KeychainAccount.cardholderProfile)
            APIService.shared.currentBusinessProfile = nil
            APIService.shared.currentCardholderProfile = nil
        }

        APIService.shared.authToken = loginResponse.token
        APIService.shared.currentUserEmail = loginResponse.user.email

        self.needsLaunchRefresh = false
        self.session = loginResponse
    }

    // MARK: - Profile, Token & Email Cache Updates

    func updateAuthToken(_ newToken: String) {
        let trimmed = newToken.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let currentSession = session else { return }

        KeychainSecureStore.saveString(trimmed, account: KeychainAccount.jwt)
        APIService.shared.authToken = trimmed
        guard currentSession.token != trimmed else { return }

        self.session = LoginResponse(
            message: currentSession.message,
            token: trimmed,
            user: currentSession.user
        )
    }

    func updateCachedBusinessProfile(_ profile: BusinessProfile) {
        guard session != nil else { return }
        KeychainSecureStore.saveCodable(profile, account: KeychainAccount.businessProfile)
    }

    func updateCachedCardholderProfile(_ profile: CardholderProfile) {
        guard session != nil else { return }
        KeychainSecureStore.saveCodable(profile, account: KeychainAccount.cardholderProfile)
        if let email = profile.email?.trimmingCharacters(in: .whitespacesAndNewlines),
           !email.isEmpty {
            updateUserEmail(email)
        }
    }

    func updateUserEmail(_ email: String) {
        let trimmed = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let currentSession = session else { return }

        APIService.shared.currentUserEmail = trimmed
        guard currentSession.user.email != trimmed else { return }

        let updatedUser = User(
            id: currentSession.user.id,
            email: trimmed,
            role: currentSession.user.role
        )
        KeychainSecureStore.saveCodable(updatedUser, account: KeychainAccount.user)
        self.session = LoginResponse(
            message: currentSession.message,
            token: currentSession.token,
            user: updatedUser
        )
    }

    // MARK: - Background Refresh on Launch

    func refreshRestoredSessionIfNeeded() async {
        guard needsLaunchRefresh, let currentSession = session else { return }
        needsLaunchRefresh = false

        APIService.shared.authToken = currentSession.token

        do {
            switch currentSession.user.role {
            case .business:
                let profile = try await APIService.shared.fetchBusinessProfile()
                updateCachedBusinessProfile(profile)
            case .cardholder:
                let profile = try await APIService.shared.getCardholderProfile(token: currentSession.token)
                updateCachedCardholderProfile(profile)
            case .lguAdmin, .superAdmin:
                break
            }
        } catch {
            // Do not log out on offline/network/temporary errors.
            // If the server returned 401 Unauthorized (or invalid/expired token),
            // APIService triggers handleUnauthorized() to clear the session cleanly.
        }
    }

    // MARK: - Logout & Unauthorized Handling

    func handleUnauthorized() {
        guard session != nil else { return }
        clearSession()
    }

    func logout() {
        clearSession()
    }

    private func clearSession() {
        clearPersistedStorage()
        APIService.shared.clearInMemoryCaches()
        APIService.shared.authToken = nil
        APIService.shared.currentUserEmail = nil
        APIService.shared.currentBusinessProfile = nil
        APIService.shared.currentCardholderProfile = nil
        self.needsLaunchRefresh = false
        self.session = nil
    }

    private func clearPersistedStorage() {
        KeychainSecureStore.delete(account: KeychainAccount.jwt)
        KeychainSecureStore.delete(account: KeychainAccount.user)
        KeychainSecureStore.delete(account: KeychainAccount.businessProfile)
        KeychainSecureStore.delete(account: KeychainAccount.cardholderProfile)
        purgeLegacyUserDefaults()
    }

    private func purgeLegacyUserDefaults() {
        defaults.removeObject(forKey: LegacyDefaultsKey.user)
        defaults.removeObject(forKey: LegacyDefaultsKey.businessProfile)
        defaults.removeObject(forKey: LegacyDefaultsKey.cardholderProfile)
    }
}
