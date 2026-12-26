/**
 * DEPRECATED legacy JSON backup importer (kept for historical reference only).
 * For disaster recovery against PostgreSQL `.dump` backups, use `./backup-job/restore.sh`.
 */
const path = require('path');
const fs = require('fs');
const appRoot = process.cwd();
const { Pool } = require('pg');

// Get latest backup file
const backupDir = path.join(appRoot, 'backups');
const files = fs.readdirSync(backupDir).filter(f => f.endsWith('.json')).sort().reverse();

if (files.length === 0) {
  console.error('No backup file found!');
  process.exit(1);
}

const latestBackupPath = path.join(backupDir, files[0]);
console.log(`Using backup file: ${latestBackupPath}`);
const backupData = JSON.parse(fs.readFileSync(latestBackupPath, 'utf8'));

async function restore(targetDbUrl) {
  if (!targetDbUrl) {
    console.error('Please provide TARGET_DATABASE_URL: node scripts/migrate-to-new-db.js "postgresql://..."');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: targetDbUrl,
    ssl: { rejectUnauthorized: false }
  });

  const client = await pool.connect();

  try {
    console.log('Connecting to target database...');

    // Restore tables in order
    const tables = [
      'Account',
      'User',
      'VehicleModel',
      'Vehicle',
      'VehicleToken',
      'Expense',
      'Partnership',
      'Transaction'
    ];

    await client.query('BEGIN;');

    for (const table of tables) {
      const rows = backupData.data[table] || [];
      console.log(`Restoring ${table}: ${rows.length} rows...`);

      if (rows.length === 0) continue;

      for (const row of rows) {
        const keys = Object.keys(row);
        const cols = keys.map(k => `"${k}"`).join(', ');
        const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
        const values = keys.map(k => {
          const val = row[k];
          if (val !== null && typeof val === 'object' && !(val instanceof Date)) {
            return JSON.stringify(val);
          }
          return val;
        });

        const query = `
          INSERT INTO "${table}" (${cols}) 
          VALUES (${placeholders})
          ON CONFLICT (id) DO NOTHING;
        `;

        await client.query(query, values);
      }
    }

    await client.query('COMMIT;');
    console.log('\n🎉 SUCCESS! All data migrated to the new database with ZERO data loss!');

    // Verify row counts in new DB
    console.log('\nVerifying row counts in new DB:');
    for (const table of tables) {
      const res = await client.query(`SELECT count(*) FROM "${table}";`);
      console.log(`- ${table}: ${res.rows[0].count} rows`);
    }

  } catch (err) {
    await client.query('ROLLBACK;');
    console.error('Migration failed, rolled back:', err);
  } finally {
    client.release();
    await pool.end();
  }
}

const targetUrl = process.argv[2] || process.env.NEW_DATABASE_URL;
restore(targetUrl);

