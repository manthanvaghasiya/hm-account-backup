import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getFileBufferFromR2 } from '@/lib/r2Storage';
import { generateVehicleDossierPdf } from '@/lib/pdfDossier';

export const maxDuration = 60;

export async function GET(request, context) {
  const errHeaders = {
    'Cache-Control': 'no-store, private',
    'X-Content-Type-Options': 'nosniff',
  };
  try {
    const session = await getSession();
    if (!session || session.role !== 'ADMIN') {
      return NextResponse.json(
        { error: 'Unauthorized: Admin access required.' },
        { status: 401, headers: errHeaders }
      );
    }

    const { id } = await context.params;
    if (!id || typeof id !== 'string' || id.length > 80) {
      return NextResponse.json(
        { error: 'Valid vehicleId is required.' },
        { status: 400, headers: errHeaders }
      );
    }

    const vehicle = await prisma.vehicle.findUnique({
      where: { id },
      include: {
        agreements: {
          orderBy: { createdAt: 'desc' },
        },
        tokens: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            status: true,
            partyType: true,
            customerName: true,
            customerMobile: true,
            date: true,
            uploadedDocs: true,
          },
        },
      },
    });

    if (!vehicle) {
      return NextResponse.json(
        { error: 'Vehicle not found.' },
        { status: 404, headers: errHeaders }
      );
    }

    const { buffer } = await generateVehicleDossierPdf({
      vehicle,
      agreements: vehicle.agreements,
      fetchFileBuffer: getFileBufferFromR2,
    });

    const { searchParams } = new URL(request.url);
    const isDownload = searchParams.get('download') === '1';
    const regSlug = (vehicle.registration || 'UNREG')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .toUpperCase();
    const filename = `Hariram-RTO-Dossier-${regSlug}.pdf`;

    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`,
        'Content-Length': buffer.length.toString(),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-cache, no-store, must-revalidate',
      },
    });
  } catch (error) {
    console.error('Vehicle RTO dossier generation error:', error?.message || 'Unknown error');
    return NextResponse.json(
      { error: 'Failed to generate Complete RTO Dossier PDF.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
