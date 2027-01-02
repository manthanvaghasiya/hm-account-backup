import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getFileStreamFromR2, isSafeDocumentKey } from '@/lib/r2Storage';
import { logStructuredError } from '@/lib/auditLog';

export const maxDuration = 60;

export async function GET(request, context) {
  try {
    const errHeaders = {
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
    };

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
        { error: 'Valid Agreement ID required.' },
        { status: 400, headers: errHeaders }
      );
    }

    const agreement = await prisma.vehicleAgreement.findUnique({
      where: { id },
      include: {
        vehicle: {
          select: { make: true, model: true, registration: true },
        },
      },
    });

    if (!agreement) {
      return NextResponse.json({ error: 'Agreement not found.' }, { status: 404, headers: errHeaders });
    }

    const { searchParams } = new URL(request.url);
    const isDownload = searchParams.get('download') === '1';
    const isAudit = searchParams.get('kind') === 'audit';
    const isUnsigned = searchParams.get('kind') === 'unsigned';

    const auditKey = agreement.auditTrail && typeof agreement.auditTrail === 'object'
      ? agreement.auditTrail.auditTrailPdfKey
      : null;
    const pdfKey = isAudit
      ? auditKey
      : isUnsigned
        ? agreement.unsignedPdfKey
        : (agreement.signedPdfKey || agreement.unsignedPdfKey);
    if (!pdfKey || !isSafeDocumentKey(pdfKey)) {
      return NextResponse.json(
        {
          error: isAudit
            ? 'Audit trail PDF not available for this agreement.'
            : isUnsigned
              ? 'Original unsigned agreement PDF not available.'
              : 'Agreement PDF not available yet.',
        },
        { status: 404, headers: errHeaders }
      );
    }

    const { stream, contentType, contentLength } = await getFileStreamFromR2(pdfKey);
    const regSlug = (agreement.vehicle?.registration || 'UNREG')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .toUpperCase();
    const extMatch = pdfKey.match(/\.(pdf|webp|png|jpe?g)$/i);
    const ext = isAudit ? 'pdf' : (extMatch ? extMatch[1].toLowerCase() : 'pdf');
    const filename = isAudit
      ? `Hariram-${agreement.agreementType}-${regSlug}-AUDIT.pdf`
      : isUnsigned
        ? `Hariram-${agreement.agreementType}-${regSlug}-ORIGINAL.pdf`
        : `Hariram-${agreement.agreementType}-${regSlug}.${ext}`;

    const headers = {
      'Content-Type': contentType || 'application/pdf',
      'Content-Disposition': `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-cache, no-store, must-revalidate',
    };
    if (contentLength !== undefined && contentLength !== null) {
      headers['Content-Length'] = contentLength.toString();
    }

    return new Response(stream, { status: 200, headers });
  } catch (error) {
    logStructuredError({ route: 'GET /api/agreements/[id]/pdf', error });
    return NextResponse.json(
      { error: 'Failed to load agreement PDF.' },
      { status: 500, headers: { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' } }
    );
  }
}
