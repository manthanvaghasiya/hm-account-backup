import { unstable_cache } from 'next/cache';
import prisma from '@/lib/prisma';

/**
 * Shared cached lookup for slow-changing brand/model dropdown data.
 * Invalidated immediately via updateTag('vehicle-models') when an admin
 * adds, updates, or deletes a brand in vehicleModels.js.
 */
export const getCachedVehicleModels = unstable_cache(
  async () => {
    return prisma.vehicleModel.findMany({
      orderBy: [{ make: 'asc' }, { model: 'asc' }],
      select: { id: true, make: true, model: true },
    });
  },
  ['vehicle-models-list'],
  {
    tags: ['vehicle-models'],
    revalidate: 300,
  }
);
