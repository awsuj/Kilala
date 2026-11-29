import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const isLocalDatabase =
  !process.env.DATABASE_URL ||
  process.env.DATABASE_URL.includes('localhost') ||
  process.env.DATABASE_URL.includes('127.0.0.1');

const rejectUnauthorized =
  process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false';
const databaseCaCert = process.env.DATABASE_CA_CERT
  ? process.env.DATABASE_CA_CERT.replace(/\\n/g, '\n')
  : undefined;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Use verified SSL for cloud databases (Supabase), disable for local/CI test containers
  ssl: isLocalDatabase
    ? false
    : {
        rejectUnauthorized,
        ...(databaseCaCert ? { ca: databaseCaCert } : {})
      }
});

export default pool;
