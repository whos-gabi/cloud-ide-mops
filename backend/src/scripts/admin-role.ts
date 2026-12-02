// Gives or takes away the admin role of an existing account:
//   npm run admin:grant -- <email>     npm run admin:revoke -- <email>
// On the server: kubectl -n cloud-ide exec deploy/backend -- node dist/scripts/admin-role.js grant <email>
import { closeDatabase, connectDatabase, runMigrations } from '../database/database.js'
import { adminService } from '../services/admin.service.js'

const [action, email] = process.argv.slice(2)
if ((action !== 'grant' && action !== 'revoke') || !email) {
  console.error('usage: admin-role grant|revoke <email>')
  process.exit(2)
}

await connectDatabase(10_000)
try {
  // In case the backend hasn't started since the role column was added.
  await runMigrations()
  const found = await adminService.setRole(email, action === 'grant' ? 'admin' : 'user')
  if (found) {
    console.log(`${email} is ${action === 'grant' ? 'now an admin' : 'no longer an admin'}`)
  } else {
    console.error(`no account with the email ${email}`)
    process.exitCode = 1
  }
} finally {
  await closeDatabase()
}
