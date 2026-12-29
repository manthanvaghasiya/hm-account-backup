import prisma from '@/lib/prisma';
import { createUser, deleteUser } from '@/actions/users';
import { UserPlus, Trash2, ShieldCheck } from 'lucide-react';
import { getSession } from '@/lib/session';
import { redirect } from 'next/navigation';
import EditUserModal from './EditUserModal';
import SubmitButton from '@/components/SubmitButton';
import VehicleModelsModal from './VehicleModelsModal';
import DownloadDataButton from '@/components/DownloadDataButton';
import { PageHeader, Card, StatusBadge, EmptyState } from '@/components/ui';

export default async function UsersPage() {
  const session = await getSession();
  if (!session || session.role !== 'ADMIN') {
    redirect('/expenses');
  }

  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      username: true,
      role: true,
      accountId: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const vehicleModels = await prisma.vehicleModel.findMany({
    orderBy: [{ make: 'asc' }, { model: 'asc' }],
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto flex flex-col gap-5 sm:gap-6 text-[var(--erp-text-primary)] pb-24 lg:pb-10">
      <PageHeader
        title="Users & Staff"
        subtitle="Manage showroom logins, access roles, and vehicle model master list."
        icon={ShieldCheck}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DownloadDataButton variant="light" />
            <VehicleModelsModal vehicleModels={vehicleModels} />
          </div>
        }
      />

      <Card
        title="Add New User"
        subtitle="Staff accounts can access Daily Expenses, Bill Desk (no profit/bank/delete access) & My Ledger."
      >
        <form action={createUser} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 lg:items-end">
          <div>
            <label className="block text-[11px] uppercase tracking-wider font-semibold mb-1.5 text-[var(--erp-text-muted)]">
              Full Name
            </label>
            <input
              type="text"
              name="name"
              required
              placeholder="e.g. Rahul Staff"
              className="w-full h-10 px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-[var(--erp-text-primary)] placeholder:text-[var(--erp-text-muted)] outline-none focus:ring-2 focus:ring-[var(--erp-accent-ring)] focus:border-[var(--erp-accent)] focus:bg-[var(--erp-surface)] transition-all text-sm font-medium"
            />
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wider font-semibold mb-1.5 text-[var(--erp-text-muted)]">
              Username
            </label>
            <input
              type="text"
              name="username"
              required
              placeholder="rahul123"
              className="w-full h-10 px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-[var(--erp-text-primary)] placeholder:text-[var(--erp-text-muted)] outline-none focus:ring-2 focus:ring-[var(--erp-accent-ring)] focus:border-[var(--erp-accent)] focus:bg-[var(--erp-surface)] transition-all text-sm font-medium"
            />
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wider font-semibold mb-1.5 text-[var(--erp-text-muted)]">
              Password
            </label>
            <input
              type="password"
              name="password"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="Strong password (min 6 chars)"
              className="w-full h-10 px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-[var(--erp-text-primary)] placeholder:text-[var(--erp-text-muted)] outline-none focus:ring-2 focus:ring-[var(--erp-accent-ring)] focus:border-[var(--erp-accent)] focus:bg-[var(--erp-surface)] transition-all text-sm font-medium"
            />
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wider font-semibold mb-1.5 text-[var(--erp-text-muted)]">
              Role
            </label>
            <select
              name="role"
              className="w-full h-10 px-3 rounded-xl border border-[var(--erp-border)] bg-[var(--erp-surface-subtle)] text-[var(--erp-text-primary)] outline-none focus:ring-2 focus:ring-[var(--erp-accent-ring)] focus:border-[var(--erp-accent)] transition-all text-sm font-medium"
            >
              <option value="STAFF">STAFF (Restricted)</option>
              <option value="ADMIN">ADMIN (Full Access)</option>
            </select>
          </div>
          <div className="sm:col-span-2 lg:col-span-1">
            <SubmitButton
              className="w-full h-10 bg-[var(--erp-accent)] hover:bg-[var(--erp-accent-hover)] text-white dark:text-[#0b0f17] rounded-xl font-semibold cursor-pointer transition-colors shadow-xs text-sm flex items-center justify-center gap-2"
              pendingText="Creating..."
            >
              <UserPlus size={15} />
              Create User
            </SubmitButton>
          </div>
        </form>
      </Card>

      <Card
        title="Active Accounts"
        subtitle={`${users.length} configured login${users.length === 1 ? '' : 's'}`}
        padding="none"
      >
        {users.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={UserPlus}
              title="No users found"
              description="Create your first staff or admin login above."
              compact
            />
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-[var(--erp-surface-subtle)]/70 border-b border-[var(--erp-border)]">
                    <th className="px-6 py-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider">Name</th>
                    <th className="px-6 py-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider">Username</th>
                    <th className="px-6 py-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider">Role</th>
                    <th className="px-6 py-3 text-[11px] font-semibold text-[var(--erp-text-muted)] uppercase tracking-wider text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--erp-border)]">
                  {users.map((user) => (
                    <tr key={user.id} className="hover:bg-[var(--erp-surface-subtle)]/50 transition-colors">
                      <td className="px-6 py-3.5 font-semibold text-[var(--erp-text-primary)] whitespace-nowrap">
                        {user.name}
                      </td>
                      <td className="px-6 py-3.5 font-mono text-xs text-[var(--erp-text-muted)] whitespace-nowrap">
                        @{user.username}
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap">
                        <StatusBadge status={user.role} />
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap text-right">
                        <div className="flex items-center justify-end gap-2">
                          <EditUserModal user={user} />
                          <form action={deleteUser}>
                            <input type="hidden" name="id" value={user.id} />
                            <SubmitButton
                              className="p-2 rounded-lg text-[var(--erp-danger)] hover:bg-[var(--erp-danger-soft)] border border-[var(--erp-danger-border)]/70 transition-colors cursor-pointer"
                              title="Delete User"
                              pendingText={<Trash2 size={15} className="opacity-50" />}
                            >
                              <Trash2 size={15} />
                            </SubmitButton>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[var(--erp-border)]">
              {users.map((user) => (
                <div key={user.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-[14px] text-[var(--erp-text-primary)] truncate">
                      {user.name}
                    </div>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="font-mono text-xs text-[var(--erp-text-muted)]">@{user.username}</span>
                      <StatusBadge status={user.role} size="xs" />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <EditUserModal user={user} />
                    <form action={deleteUser}>
                      <input type="hidden" name="id" value={user.id} />
                      <SubmitButton
                        className="p-2 rounded-lg bg-[var(--erp-danger-soft)] text-[var(--erp-danger)] border border-[var(--erp-danger-border)] cursor-pointer"
                        title="Delete User"
                        pendingText={<Trash2 size={14} className="opacity-50" />}
                      >
                        <Trash2 size={14} />
                      </SubmitButton>
                    </form>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
