/**
 * One-time high-DPI generator for Hariram Motors Gujarati Purchase Agreement background.
 * Uses local headless Google Chrome (HarfBuzz Indic shaping) so ZERO Gujarati matras break.
 * Matched stationery set with scripts/render-sale-bg.mjs (same logo, maroon #8B2626, cream #FDF9F4).
 *
 * Usage: node scripts/render-purchase-bg.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import {
  BG_WIDTH_PX,
  BG_HEIGHT_PX,
  PURCHASE_AGREEMENT_GUJARATI_RULES,
  PURCHASE_CHECKLIST_ITEMS,
  PURCHASE_PX_SLOTS,
} from '../src/lib/purchaseBillBookLayout.js';

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();
const HTML_OUT = path.join(ROOT, 'src', 'lib', 'templates', 'purchase-agreement-bg.html');
const PNG_OUT = path.join(ROOT, 'public', 'templates', 'purchase-bg.png');
const LOGO_PATH = path.join(ROOT, 'public', 'without_background_logo.png');

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
];

async function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    try {
      await fs.access(p);
      return p;
    } catch {}
  }
  throw new Error('No local Chrome/Edge binary found to pre-render purchase-bg.png');
}

function buildHtml(logoDataUri) {
  const S = PURCHASE_PX_SLOTS;
  const rulesText = PURCHASE_AGREEMENT_GUJARATI_RULES
    .map((r, i) => `<span><strong>${i + 1}.</strong> ${r}</span>`)
    .join(' &nbsp;+ &nbsp;');

  const checklistHtml = PURCHASE_CHECKLIST_ITEMS.map((item, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = S.checklistStartX[col];
    const y = S.checklistStartY + row * S.checklistRowStep;
    return `
      <div style="position:absolute; left:${x}px; top:${y}px; display:flex; align-items:center; gap:8px;">
        <div style="width:${S.checklistBoxSize}px; height:${S.checklistBoxSize}px; border:1.4px solid #8b2626; border-radius:3px; background:#fff;"></div>
        <span style="font-size:11.2px; font-weight:700; color:#5b1414; white-space:nowrap;">${item.label}</span>
      </div>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="gu">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${BG_WIDTH_PX}px;
    height: ${BG_HEIGHT_PX}px;
    overflow: hidden;
    background: #fdf9f4;
    font-family: 'Noto Sans Gujarati', 'Nirmala UI', 'Shruti', sans-serif;
    color: #5b1414;
    -webkit-font-smoothing: antialiased;
  }
  .page {
    position: relative;
    width: ${BG_WIDTH_PX}px;
    height: ${BG_HEIGHT_PX}px;
    background: #fdf9f4;
    border: 2.5px solid #8b2626;
  }
  .inner-frame {
    position: absolute;
    inset: 14px;
    border: 1.4px solid #8b2626;
    border-radius: 6px;
    background: #fffdfb;
  }
  .header-band {
    position: absolute;
    left: 14px;
    top: 14px;
    width: ${BG_WIDTH_PX - 28}px;
    height: 100px;
    background: linear-gradient(135deg, #7e1f1f 0%, #9b2c2c 55%, #7a1c1c 100%);
    border-radius: 4px 4px 0 0;
    border-bottom: 2px solid #5f1414;
  }
  .logo-wrap {
    position: absolute;
    left: 50%;
    top: 22px;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }
  .logo-img {
    height: 54px;
    width: auto;
    filter: brightness(0) invert(1);
    opacity: 0.96;
  }
  .logo-sub {
    font-size: 9px;
    letter-spacing: 2.8px;
    color: #f8e4d8;
    font-weight: 600;
    text-transform: uppercase;
  }
  .phone-pill {
    position: absolute;
    top: 32px;
    width: 170px;
    height: 26px;
    border: 1px solid rgba(255,255,255,0.38);
    border-radius: 5px;
    background: rgba(0,0,0,0.14);
  }
  .phone-pill.left { left: 40px; }
  .phone-pill.right { right: 40px; }
  .phone-cap {
    position: absolute;
    top: 18px;
    font-size: 8.5px;
    letter-spacing: 1px;
    color: #f6dfd3;
    font-weight: 700;
    text-transform: uppercase;
  }
  .phone-cap.left { left: 42px; }
  .phone-cap.right { right: 42px; }

  .mode-micro-pill {
    position: absolute;
    right: 40px;
    top: 68px;
    font-size: 8.8px;
    font-weight: 800;
    letter-spacing: 1.1px;
    color: #fff;
    background: rgba(0,0,0,0.28);
    border: 1px solid rgba(255,255,255,0.45);
    border-radius: 999px;
    padding: 2px 10px 2.5px;
    white-space: nowrap;
  }

  .pill-title {
    position: absolute;
    left: 50%;
    top: 96px;
    transform: translateX(-50%);
    background: #8b2626;
    color: #fff;
    padding: 4px 26px 5px;
    border-radius: 999px;
    font-size: 14.5px;
    font-weight: 700;
    border: 2px solid #fffdfb;
    box-shadow: 0 2px 6px rgba(91,20,20,0.22);
    white-space: nowrap;
    letter-spacing: 0.4px;
  }

  .lbl {
    position: absolute;
    font-size: 12.2px;
    font-weight: 700;
    color: #7b1e1e;
    line-height: 1.3;
  }
  .line-slot {
    position: absolute;
    border-bottom: 1px solid #a95454;
  }
  .framed-box {
    position: absolute;
    border: 1.4px solid #8b2626;
    border-radius: 5px;
    background: #fdf6f0;
  }
  .framed-lbl {
    position: absolute;
    background: #8b2626;
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    padding: 4px 8px;
    border-radius: 4px 0 0 4px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .decl {
    position: absolute;
    left: 38px;
    right: 38px;
    font-size: 11.4px;
    line-height: 21.5px;
    font-weight: 600;
    color: #5b1414;
  }

  .sig-box {
    position: absolute;
    border: 1.5px solid #8b2626;
    border-radius: 4px;
    background: #fff;
  }
  .sig-label {
    position: absolute;
    left: 38px;
    width: 100px;
    font-size: 12px;
    font-weight: 700;
    color: #7b1e1e;
    text-align: right;
    padding-right: 6px;
  }

  .price-tbl {
    position: absolute;
    left: 312px;
    top: 476px;
    width: 200px;
    border-collapse: collapse;
    border: 1.5px solid #8b2626;
  }
  .price-tbl tr { height: 32px; }
  .price-tbl td.k {
    width: 82px;
    background: #f9ebe3;
    border: 1px solid #8b2626;
    padding: 0 6px;
    font-size: 10.6px;
    font-weight: 700;
    color: #6b1515;
    white-space: nowrap;
  }
  .price-tbl td.v {
    border: 1px solid #8b2626;
    background: #fff;
  }

  .hisab-box {
    position: absolute;
    left: 518px;
    top: 476px;
    width: 228px;
    height: 160px;
    border: 1.5px solid #8b2626;
    border-radius: 5px;
    background: #fff;
    overflow: hidden;
  }
  .hisab-head {
    height: 24px;
    background: #f7e4da;
    border-bottom: 1.2px solid #8b2626;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11.5px;
    font-weight: 700;
    color: #6b1515;
  }
  .ruled-line {
    border-bottom: 1px dashed #e2c5b8;
    height: 19px;
  }

  .docs-pill {
    position: absolute;
    left: 50%;
    top: 678px;
    transform: translateX(-50%);
    background: #8b2626;
    color: #fff;
    padding: 2.5px 22px 3.5px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 700;
    border: 1.5px solid #fff;
    white-space: nowrap;
    box-shadow: 0 1px 4px rgba(91,20,20,0.18);
  }
  .docs-frame {
    position: absolute;
    left: 34px;
    right: 34px;
    top: 694px;
    height: 232px;
    border: 1.4px solid #8b2626;
    border-radius: 6px;
    background: #fffaf6;
  }

  .rules-box {
    position: absolute;
    left: 34px;
    right: 34px;
    top: 938px;
    border: 1.8px solid #8b2626;
    border-radius: 5px;
    background: #fdf2ec;
    display: flex;
    overflow: hidden;
    min-height: 98px;
  }
  .rules-side {
    width: 72px;
    background: #8b2626;
    color: #fff;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-size: 10.6px;
    font-weight: 700;
    line-height: 1.38;
    text-align: center;
    padding: 6px 4px;
    flex-shrink: 0;
  }
  .rules-body {
    flex: 1;
    padding: 7px 11px;
    font-size: 9.7px;
    line-height: 1.52;
    font-weight: 600;
    color: #4f1212;
  }
  .footer-tagline {
    position: absolute;
    left: 50%;
    top: 1044px;
    transform: translateX(-50%);
    font-size: 20px;
    font-weight: 800;
    color: #8b2626;
    letter-spacing: 1px;
  }
</style>
</head>
<body>
<div class="page">
  <div class="inner-frame"></div>

  <!-- Top Maroon Header Band -->
  <div class="header-band"></div>
  <div class="phone-cap left">Showroom Call</div>
  <div class="phone-pill left"></div>
  <div class="phone-cap right">Office / Inquiry</div>
  <div class="phone-pill right"></div>
  <div class="mode-micro-pill">PURCHASE / ખરીદ</div>

  <div class="logo-wrap">
    ${logoDataUri ? `<img class="logo-img" src="${logoDataUri}" alt="Hariram Motors" />` : `<div style="font-size:24px;font-weight:900;color:#fff;letter-spacing:2px;">HARIRAM MOTORS</div>`}
    <div class="logo-sub">Surat, Gujarat · Pre-Owned Vehicles</div>
  </div>
  <div class="pill-title">વાહન ખરીદ ખત</div>

  <!-- Row 1: Mobiles -->
  <div class="lbl" style="left:38px; top:139px;">વેચનાર મો. :</div>
  <div class="line-slot" style="left:118px; top:158px; width:198px;"></div>

  <div class="lbl" style="left:486px; top:139px;">લેનાર મો. :</div>
  <div class="line-slot" style="left:558px; top:158px; width:188px;"></div>

  <!-- Row 2: Names & Seller Multi-line Address -->
  <div class="lbl" style="left:38px; top:172px;">વાહન વેચનાર :</div>
  <div class="line-slot" style="left:132px; top:191px; width:264px;"></div>

  <div class="lbl" style="left:412px; top:172px;">વાહન લેનાર :</div>
  <div class="line-slot" style="left:496px; top:191px; width:250px;"></div>

  <div class="line-slot" style="left:40px; top:216px; width:356px;"></div>
  <div class="line-slot" style="left:40px; top:239px; width:356px;"></div>

  <!-- Row 3: 3 Framed Metadata Pills -->
  <div class="framed-box" style="left:38px; top:248px; width:252px; height:26px;"></div>
  <div class="framed-lbl" style="left:38px; top:248px; width:82px; height:26px;">રજી. નંબર</div>

  <div class="framed-box" style="left:308px; top:248px; width:148px; height:26px;"></div>
  <div class="framed-lbl" style="left:308px; top:248px; width:60px; height:26px;">મોડલ</div>

  <div class="framed-box" style="left:472px; top:248px; width:274px; height:26px;"></div>
  <div class="framed-lbl" style="left:472px; top:248px; width:68px; height:26px;">તારીખ</div>

  <!-- Vehicle Verification Specs -->
  <div class="lbl" style="left:38px; top:299px;">મેઈક :</div>
  <div class="line-slot" style="left:82px; top:317px; width:284px;"></div>
  <div class="lbl" style="left:384px; top:299px;">ચેસીસ નંબર :</div>
  <div class="line-slot" style="left:466px; top:317px; width:278px;"></div>

  <div class="lbl" style="left:38px; top:323px;">કલર :</div>
  <div class="line-slot" style="left:82px; top:341px; width:284px;"></div>
  <div class="lbl" style="left:384px; top:323px;">એન્જીન નંબર :</div>
  <div class="line-slot" style="left:466px; top:341px; width:278px;"></div>

  <!-- Handover Cut-off Timestamp -->
  <div class="lbl" style="left:38px; top:353px;">આ વાહનનો કબ્જો આજરોજ તા.</div>
  <div class="line-slot" style="left:242px; top:371px; width:132px;"></div>
  <div class="lbl" style="left:382px; top:353px;">વાર</div>
  <div class="line-slot" style="left:408px; top:371px; width:122px;"></div>
  <div class="lbl" style="left:538px; top:353px;">સમય</div>
  <div class="line-slot" style="left:572px; top:371px; width:124px;"></div>
  <div class="lbl" style="left:702px; top:353px;">એ લીધો.</div>

  <!-- Pre-Purchase Liability Declaration -->
  <div class="decl" style="top:384px;">
    આથી હું મારી કાયદેસરની માલિકીનું ઉપરોક્ત વાહન ચાલુ અને તપાસેલ સ્થિતિમાં <strong>Hariram Motors</strong> ને રાજીખુશીથી વેચાણ આપું છું.
    ઉપર જણાવેલ તારીખ અને સમય પહેલાંના મોટર વ્હીકલ એક્ટના નિયમ-કાયદા, ઈ-ચલણ, અકસ્માત, પોલીસ/કોર્ટ મેટર, R.T.O. ટેક્ષ,
    વીમા દાવા તથા કોઈપણ ન જણાવેલ લોન/હાઈપોથિકેશનની સંપૂર્ણ જવાબદારી માત્ર વાહન વેચનારની રહેશે.
  </div>

  <!-- 3-Column Center Section -->
  <!-- LEFT: Stacked Signature Boxes (PURCHASE: Seller/Customer TOP, Buyer/Dealer BOTTOM) -->
  <div class="sig-label" style="top:503px;">વાહન વેચનાર</div>
  <div class="sig-box" style="left:${S.sellerSignBox.x}px; top:${S.sellerSignBox.y}px; width:${S.sellerSignBox.w}px; height:${S.sellerSignBox.h}px;"></div>

  <div class="sig-label" style="top:587px;">વાહન લેનાર</div>
  <div class="sig-box" style="left:${S.buyerSignBox.x}px; top:${S.buyerSignBox.y}px; width:${S.buyerSignBox.w}px; height:${S.buyerSignBox.h}px;"></div>

  <div class="lbl" style="left:38px; top:645px; font-size:10.6px; width:270px;">
    મૂળ દસ્તાવેજ તથા વાહન તપાસીને કબ્જો લીધો છે.
  </div>

  <!-- CENTER: 5-Row Purchase Financial Table -->
  <table class="price-tbl">
    <tr><td class="k">ખરીદ કિંમત</td><td class="v"></td></tr>
    <tr><td class="k">કપાત / લોન</td><td class="v"></td></tr>
    <tr><td class="k">કુલ રકમ</td><td class="v"></td></tr>
    <tr><td class="k">ચૂકવેલ / ટોકન</td><td class="v"></td></tr>
    <tr><td class="k">બાકી રકમ</td><td class="v"></td></tr>
  </table>

  <!-- RIGHT: Payout Log -->
  <div class="hisab-box">
    <div class="hisab-head">ચુકવણીની વિગત</div>
    <div style="padding:20px 8px 4px;">
      <div class="ruled-line"></div>
      <div class="ruled-line"></div>
      <div class="ruled-line"></div>
      <div class="ruled-line"></div>
      <div class="ruled-line"></div>
      <div class="ruled-line"></div>
    </div>
  </div>

  <!-- Document Handover & Possession Note -->
  <div class="docs-frame"></div>
  <div class="docs-pill">દસ્તાવેજ અને કબ્જા નોટ</div>

  ${checklistHtml}

  <div class="lbl" style="left:46px; top:822px; font-size:10.8px;">વિશેષ નોંધ :</div>
  <div class="line-slot" style="left:130px; top:839px; width:614px;"></div>

  <div class="lbl" style="left:46px; top:858px; font-size:11px;">કબ્જો તા.</div>
  <div class="line-slot" style="left:110px; top:875px; width:144px;"></div>
  <div class="lbl" style="left:270px; top:858px; font-size:11px;">સમય</div>
  <div class="line-slot" style="left:304px; top:875px; width:112px;"></div>
  <div class="lbl" style="left:424px; top:858px; font-size:11px;">કલાકે વાહન તથા ઉપર મુજબના કાગળો સંભાળેલ છે.</div>

  <div class="lbl" style="left:46px; top:884px; font-size:11px;">બાકી દસ્તાવેજ/NOC</div>
  <div class="line-slot" style="left:160px; top:901px; width:58px;"></div>
  <div class="lbl" style="left:224px; top:884px; font-size:11px;">દિવસમાં તા.</div>
  <div class="line-slot" style="left:296px; top:901px; width:112px;"></div>
  <div class="lbl" style="left:414px; top:884px; font-size:11px;">વાર</div>
  <div class="line-slot" style="left:446px; top:901px; width:118px;"></div>
  <div class="lbl" style="left:570px; top:884px; font-size:11px;">સુધીમાં આપવાના રહેશે.</div>

  <!-- Bottom Maroon Rules Box -->
  <div class="rules-box">
    <div class="rules-side">
      <span>વિશેષ</span>
      <span>નોંધ</span>
      <span>ખરીદ</span>
      <span>નિયમો</span>
    </div>
    <div class="rules-body">${rulesText}</div>
  </div>

  <!-- Footer Tagline -->
  <div class="footer-tagline">વિશ્વાસનું પ્રતિક</div>
</div>
</body>
</html>`;
}

async function main() {
  let logoDataUri = '';
  try {
    const raw = await fs.readFile(LOGO_PATH);
    logoDataUri = `data:image/png;base64,${raw.toString('base64')}`;
  } catch (err) {
    console.warn('Logo not found, using text wordmark fallback:', err.message);
  }

  const html = buildHtml(logoDataUri);
  await fs.mkdir(path.dirname(HTML_OUT), { recursive: true });
  await fs.mkdir(path.dirname(PNG_OUT), { recursive: true });
  await fs.writeFile(HTML_OUT, html, 'utf8');

  const chrome = await findChrome();
  const fileUrl = pathToFileURL(HTML_OUT).href;
  await execFileAsync(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    `--window-size=${BG_WIDTH_PX},${BG_HEIGHT_PX}`,
    '--force-device-scale-factor=3',
    `--screenshot=${PNG_OUT}`,
    fileUrl,
  ]);

  const stat = await fs.stat(PNG_OUT);
  console.log(`Generated ${PNG_OUT} (${Math.round(stat.size / 1024)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
