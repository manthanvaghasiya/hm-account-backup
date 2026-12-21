'use server';

import prisma from '@/lib/prisma';
import { getSession } from '@/lib/session';

/**
 * Global quick search across Vehicles by registration, make/model, buyer/seller name, or mobile.
 * Protected strictly behind authenticated ADMIN session.
 */
export async function quickSearchVehicles(rawQuery) {
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return { success: false, error: 'Unauthorized', results: [] };
    }

    const q = String(rawQuery || '').trim().slice(0, 80);
    if (q.length < 2) {
      return { success: true, results: [] };
    }

    const rows = await prisma.vehicle.findMany({
      where: {
        OR: [
          { registration: { contains: q, mode: 'insensitive' } },
          { make: { contains: q, mode: 'insensitive' } },
          { model: { contains: q, mode: 'insensitive' } },
          { customerName: { contains: q, mode: 'insensitive' } },
          { sellerName: { contains: q, mode: 'insensitive' } },
          { customerMobile: { contains: q, mode: 'insensitive' } },
          { sellerMobile: { contains: q, mode: 'insensitive' } },
        ],
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 10,
      select: {
        id: true,
        make: true,
        model: true,
        year: true,
        registration: true,
        status: true,
        purchasePrice: true,
        salePrice: true,
        purchaseDate: true,
        saleDate: true,
        sellerName: true,
        customerName: true,
      },
    });

    return {
      success: true,
      results: rows.map((r) => ({
        ...r,
        purchasePrice: Number(r.purchasePrice || 0),
        salePrice: r.salePrice ? Number(r.salePrice) : null,
        purchaseDate: r.purchaseDate ? r.purchaseDate.toISOString() : null,
        saleDate: r.saleDate ? r.saleDate.toISOString() : null,
      })),
    };
  } catch (error) {
    console.error('quickSearchVehicles error:', error);
    return { success: false, error: 'Search failed', results: [] };
  }
}
