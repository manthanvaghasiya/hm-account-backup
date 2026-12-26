'use server';

import prisma from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/authGuard';
import { logAuditEvent } from '@/lib/auditLog';

const ALLOWED_ROLES = new Set(['ADMIN', 'STAFF']);

export async function createUser(formData) {
  const actor = await requireAdmin();

  const name = formData.get('name')?.toString().trim();
  const username = formData.get('username')?.toString().trim();
  const password = formData.get('password')?.toString() || '';
  const role = formData.get('role')?.toString().trim().toUpperCase();

  if (!name || name.length > 80) {
    throw new Error('Valid name is required (max 80 characters)');
  }
  if (!username || username.length > 80) {
    throw new Error('Valid username is required (max 80 characters)');
  }
  if (password.length < 6) {
    throw new Error('Password must be at least 6 characters long');
  }
  if (!ALLOWED_ROLES.has(role)) {
    throw new Error('Invalid role specified');
  }

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    throw new Error('Username already exists');
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  await prisma.$transaction(async (tx) => {
    let accountId = null;

    if (role === 'STAFF') {
      const account = await tx.account.create({
        data: {
          name,
          type: 'STAFF',
          openingBalance: 0
        }
      });
      accountId = account.id;
    }

    await tx.user.create({
      data: {
        name,
        username,
        password: hashedPassword,
        role,
        accountId
      }
    });
  });

  revalidatePath('/users');
  revalidatePath('/accounts');
  logAuditEvent({ event: 'USER_CREATE', actor, target: username, meta: { role } });
}

export async function deleteUser(formData) {
  const session = await requireAdmin();
  const id = formData.get('id')?.toString().trim();
  if (!id) throw new Error('User ID is required');

  if (id === session.userId || id === session.id) {
    throw new Error('Cannot delete yourself');
  }

  await prisma.$transaction(async (tx) => {
    const userToDelete = await tx.user.findUnique({ where: { id } });
    if (!userToDelete) return;

    if (userToDelete.role === 'ADMIN') {
      const adminCount = await tx.user.count({ where: { role: 'ADMIN' } });
      if (adminCount <= 1) {
        throw new Error('Cannot delete the last remaining ADMIN account.');
      }
    }
    
    // Nullify expenses to prevent foreign key constraint crash
    await tx.expense.updateMany({
      where: { submittedById: id },
      data: { submittedById: null }
    });

    // Delete the user
    await tx.user.delete({
      where: { id }
    });

    // Clean up orphaned STAFF account
    if (userToDelete.accountId) {
      const txCount = await tx.transaction.count({
        where: { accountId: userToDelete.accountId }
      });

      if (txCount > 0) {
        throw new Error('Cannot delete this user because they have recorded UPAD/Salary transactions. Please settle and clear their account first, or ask the developer to implement soft-deletion.');
      }

      await tx.account.delete({
        where: { id: userToDelete.accountId }
      });
    }
  });

  revalidatePath('/users');
  logAuditEvent({ event: 'USER_DELETE', actor: session, target: id });
}

export async function updateUser(formData) {
  const actor = await requireAdmin();

  const id = formData.get('id')?.toString().trim();
  const name = formData.get('name')?.toString().trim();
  const username = formData.get('username')?.toString().trim();
  const password = formData.get('password')?.toString() || '';
  const role = formData.get('role')?.toString().trim().toUpperCase();

  if (!id || !name || name.length > 80 || !username || username.length > 80) {
    throw new Error('Valid user ID, name, and username are required');
  }
  if (!ALLOWED_ROLES.has(role)) {
    throw new Error('Invalid role specified');
  }
  if (password.trim() !== '' && password.length < 6) {
    throw new Error('New password must be at least 6 characters long');
  }

  await prisma.$transaction(async (tx) => {
    const current = await tx.user.findUnique({ where: { id } });
    if (!current) throw new Error('User not found');

    if (current.role === 'ADMIN' && role !== 'ADMIN') {
      const adminCount = await tx.user.count({ where: { role: 'ADMIN' } });
      if (adminCount <= 1) {
        throw new Error('Cannot demote the last remaining ADMIN account.');
      }
    }

    if (username !== current.username) {
      const dup = await tx.user.findUnique({ where: { username } });
      if (dup) throw new Error('Username already exists');
    }

    const updateData = { name, username, role };
    if (password.trim() !== '') {
      updateData.password = await bcrypt.hash(password, 10);
    }

    await tx.user.update({
      where: { id },
      data: updateData
    });
  });

  revalidatePath('/users');
  logAuditEvent({ event: 'USER_UPDATE', actor, target: id, meta: { role, passwordChanged: password.trim() !== '' } });
}

