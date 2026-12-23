/**
 * One-time high-DPI generator for Hariram Motors Gujarati Sale Agreement background.
 * Uses local headless Google Chrome (HarfBuzz Indic shaping) so ZERO Gujarati matras break.
 *
 * Usage: node scripts/render-sale-bg.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import {
  BG_WIDTH_PX,
  BG_HEIGHT_PX,
  SALE_AGREEMENT_GUJARATI_RULES,
  SALE_PX_SLOTS,
} from '../src/lib/saleBillBookLayout.js';

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();
const HTML_OUT = path.join(ROOT, 'src', 'lib', 'templates', 'sale-agreement-bg.html');
const PNG_OUT = path.join(ROOT, 'public', 'templates', 'sale-bg.png');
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
  throw new Error('No local Chrome/Edge binary found to pre-render sale-bg.png');
}

function buildHtml(logoDataUri) {
  const S = SALE_PX_SLOTS;
  const rulesText = SALE_AGREEMENT_GUJARATI_RULES
    .map((r, i) => `<span><strong>${i + 1}.</strong> ${r}</span>`)
    .join(' &nbsp;+ &nbsp;');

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
  /* Outer subtle inner hairline */
  .inner-frame {
    position: absolute;
    inset: 14px;
    border: 1.4px solid #8b2626;
    border-radius: 6px;
    background: #fffdfb;
  }
  /* Top Maroon Header Band */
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

  /* Centered Maroon Pill Heading */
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

  /* Absolute label helper */
  .lbl {
    position: absolute;
    font-size: 12.5px;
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

  /* Declaration text */
  .decl {
    position: absolute;
    left: 38px;
    right: 38px;
    font-size: 12px;
    line-height: 25px;
    font-weight: 600;
    color: #5b1414;
  }
  .inline-blank {
    display: inline-block;
    border-bottom: 1px solid #a95454;
    height: 18px;
    vertical-align: bottom;
    margin: 0 3px;
  }

  /* Center 3-column section */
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
    font-size: 12.5px;
    font-weight: 700;
    color: #7b1e1e;
    text-align: right;
    padding-right: 6px;
  }

  .price-tbl {
    position: absolute;
    left: 314px;
    top: 504px;
    width: 196px;
    border-collapse: collapse;
    border: 1.5px solid #8b2626;
  }
  .price-tbl tr { height: 32px; }
  .price-tbl td.k {
    width: 66px;
    background: #f9ebe3;
    border: 1px solid #8b2626;
    padding: 0 6px;
    font-size: 12px;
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
    top: 504px;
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
    font-size: 12px;
    font-weight: 700;
    color: #6b1515;
  }

  /* Broker Disclaimer Bar */
  .broker-bar {
    position: absolute;
    left: 38px;
    right: 38px;
    top: 686px;
    border-top: 1.5px solid #8b2626;
    border-bottom: 1.5px solid #8b2626;
    background: #fbf1ea;
    padding: 5px 10px;
    font-size: 11.2px;
    font-weight: 700;
    color: #6b1515;
    line-height: 1.4;
  }
  .deliv-pill {
    position: absolute;
    left: 50%;
    top: 722px;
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

  /* Bottom Maroon Rules Box */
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
    width: 68px;
    background: #8b2626;
    color: #fff;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-size: 11.5px;
    font-weight: 700;
    text-align: center;
    padding: 6px 4px;
    line-height: 1.35;
    flex-shrink: 0;
  }
  .rules-body {
    flex: 1;
    padding: 7px 10px;
    font-size: 9.8px;
    line-height: 1.55;
    font-weight: 600;
    color: #5b1414;
    text-align: justify;
  }
  .footer-tagline {
    position: absolute;
    left: 0;
    right: 0;
    top: 1051px;
    text-align: center;
    font-size: 17px;
    font-weight: 800;
    color: #8b2626;
    letter-spacing: 0.6px;
  }
</style>
</head>
<body>
<div class="page">
  <div class="inner-frame"></div>

  <!-- Top Maroon Band -->
  <div class="header-band"></div>
  <span class="phone-cap left">Showroom Call</span>
  <div class="phone-pill left"></div>
  <div class="logo-wrap">
    ${logoDataUri ? `<img class="logo-img" src="${logoDataUri}" alt="Hariram Motors" />` : `<div style="color:#fff;font-size:26px;font-weight:800;letter-spacing:2px;">HARIRAM MOTORS</div>`}
    <div class="logo-sub">Surat, Gujarat · Pre-Owned Vehicles</div>
  </div>
  <span class="phone-cap right">Office / Inquiry</span>
  <div class="phone-pill right"></div>
  <div class="mode-micro-pill">SALE / વેચાણ</div>

  <!-- Title Pill -->
  <div class="pill-title">વાહન વેચાણ ખત</div>

  <!-- Row 1: Mobiles -->
  <div class="lbl" style="left:42px; top:139px;">લેનાર મો. :</div>
  <div class="line-slot" style="left:118px; top:158px; width:190px;"></div>
  <div class="lbl" style="left:486px; top:139px;">વેચનાર મો. :</div>
  <div class="line-slot" style="left:560px; top:158px; width:184px;"></div>

  <!-- Row 2: Names & Address -->
  <div class="lbl" style="left:42px; top:173px;">વાહન લેનાર :</div>
  <div class="line-slot" style="left:126px; top:192px; width:272px;"></div>
  <div class="lbl" style="left:412px; top:173px;">વાહન વેચનાર :</div>
  <div class="line-slot" style="left:492px; top:192px; width:254px;"></div>
  <div class="line-slot" style="left:42px; top:216px; width:356px;"></div>
  <div class="line-slot" style="left:42px; top:239px; width:356px;"></div>

  <!-- Row 3: 3 Framed Metadata Pills -->
  <div class="framed-box" style="left:42px; top:248px; width:246px; height:26px;"></div>
  <div class="framed-lbl" style="left:42px; top:248px; width:82px; height:26px;">રજી. નંબર</div>

  <div class="framed-box" style="left:298px; top:248px; width:158px; height:26px;"></div>
  <div class="framed-lbl" style="left:298px; top:248px; width:74px; height:26px;">મોડલ</div>

  <div class="framed-box" style="left:466px; top:248px; width:280px; height:26px;"></div>
  <div class="framed-lbl" style="left:466px; top:248px; width:76px; height:26px;">તારીખ</div>

  <!-- Sale Declaration Section -->
  <div class="lbl" style="left:42px; top:283px; font-size:11.5px;">આથી હું મારી પોતાની માલિકીનું વાહન કે જે —</div>

  <div class="lbl" style="left:42px; top:307px; font-size:11.5px;">મેઈક :</div>
  <div class="line-slot" style="left:84px; top:323px; width:282px;"></div>
  <div class="lbl" style="left:386px; top:307px; font-size:11.5px;">ચેસીસ નંબર :</div>
  <div class="line-slot" style="left:466px; top:323px; width:280px;"></div>

  <div class="lbl" style="left:42px; top:332px; font-size:11.5px;">કલર :</div>
  <div class="line-slot" style="left:84px; top:348px; width:282px;"></div>
  <div class="lbl" style="left:386px; top:332px; font-size:11.5px;">એન્જીન નંબર :</div>
  <div class="line-slot" style="left:466px; top:348px; width:280px;"></div>

  <div class="lbl" style="left:42px; top:357px; font-size:11.5px;">તે હું રાજીખુશીથી ભાઈશ્રી / શ્રી</div>
  <div class="line-slot" style="left:188px; top:373px; width:522px;"></div>

  <div class="lbl" style="left:42px; top:382px; font-size:11.5px;">રહેવાસી</div>
  <div class="line-slot" style="left:96px; top:398px; width:530px;"></div>
  <div class="lbl" style="left:634px; top:382px; font-size:11.5px;">ને વેચાણથી આપું છું.</div>

  <div class="lbl" style="left:42px; top:407px; font-size:11.3px;">આ વાહનનો કબજો આજરોજ તા.</div>
  <div class="line-slot" style="left:262px; top:423px; width:132px;"></div>
  <div class="lbl" style="left:402px; top:407px; font-size:11.3px;">વાર</div>
  <div class="line-slot" style="left:430px; top:423px; width:120px;"></div>
  <div class="lbl" style="left:558px; top:407px; font-size:11.3px;">સમય</div>
  <div class="line-slot" style="left:596px; top:423px; width:120px;"></div>
  <div class="lbl" style="left:722px; top:407px; font-size:11.3px;">એ</div>

  <div class="decl" style="top:430px; font-size:10.6px; line-height:19px;">
    સોંપેલ છે. તે સમય સુધીની મોટર વ્હીકલ એક્ટના નિયમ-કાયદા અને R.T.O. ટેક્ષ, વીમા તેમજ ટ્રાફિક દંડની જવાબદારી મારી રહે છે.
    આજરોજ આ વાહનના દરેક પેપર્સ તમોએ ચકાસી જોયા છે. ચેસીસ તથા એન્જીન નંબર R.C. બુક મુજબ વાહનમાં તમોએ ચેક કરેલ છે.
    વાહન તમોએ જોઈ-ચકાસી સમજીને ચાલુ સ્થિતિમાં લીધેલ છે અને કબજો સંભાળેલ છે. આજ પછી આ વાહનની દરેક જાતની સંપૂર્ણ જવાબદારી લેનારની રહેશે.
  </div>

  <!-- 3-Column Center Section -->
  <!-- LEFT: Stacked Signature Boxes -->
  <div class="sig-label" style="top:534px;">વાહન વેચનાર</div>
  <div class="sig-box" style="left:${S.sellerSignBox.x}px; top:${S.sellerSignBox.y}px; width:${S.sellerSignBox.w}px; height:${S.sellerSignBox.h}px;"></div>

  <div class="sig-label" style="top:618px;">વાહન લેનાર</div>
  <div class="sig-box" style="left:${S.buyerSignBox.x}px; top:${S.buyerSignBox.y}px; width:${S.buyerSignBox.w}px; height:${S.buyerSignBox.h}px;"></div>

  <div class="lbl" style="left:42px; top:668px; font-size:11px; color:#8b2626;">એડવાન્સ પેમેન્ટ પાછું મળશે નહીં.</div>

  <!-- CENTER: 5-Row Price Table -->
  <table class="price-tbl">
    <tr><td class="k">વે.કિંમત</td><td class="v"></td></tr>
    <tr><td class="k">કમીશન</td><td class="v"></td></tr>
    <tr><td class="k">કુલ</td><td class="v" style="background:#fdf6f0;"></td></tr>
    <tr><td class="k">એડવાન્સ</td><td class="v"></td></tr>
    <tr><td class="k">બાકી</td><td class="v" style="background:#fdf6f0;"></td></tr>
  </table>

  <!-- RIGHT: Hisab / Payment History Box -->
  <div class="hisab-box">
    <div class="hisab-head">સોદો કરનારનો હિસાબ</div>
  </div>

  <!-- Broker Disclaimer -->
  <div class="broker-bar">
    વિશેષ નોંધ :- આ વાહનના સોદામાં અમો બ્રોકરની કોઈપણ જવાબદારી રહેતી નથી. R.T.O. ખર્ચો લેનાર પાર્ટી પર રહેશે.
  </div>
  <div class="deliv-pill">ડિલીવરી નોટ</div>

  <!-- Delivery Note Text -->
  <div class="lbl" style="left:42px; top:755px; font-size:11.5px;">ઉપર મુજબ વેચાણ કરારમાં જણાવેલ વાહન શ્રી</div>
  <div class="line-slot" style="left:340px; top:771px; width:348px;"></div>
  <div class="lbl" style="left:696px; top:755px; font-size:11.5px;">પાસેથી</div>

  <div class="lbl" style="left:42px; top:780px; font-size:11.3px;">આજરોજ તા.</div>
  <div class="line-slot" style="left:120px; top:796px; width:132px;"></div>
  <div class="lbl" style="left:260px; top:780px; font-size:11.3px;">સમય</div>
  <div class="line-slot" style="left:296px; top:796px; width:112px;"></div>
  <div class="lbl" style="left:416px; top:780px; font-size:11.3px;">કલાકે સંભાળેલ છે. હવે પછી આ વાહનની સંપૂર્ણ જવાબદારી</div>

  <div class="decl" style="top:804px; font-size:10.9px; line-height:20.5px;">
    અમારી રહેશે. આ વાહનના ચેસીસ તથા એન્જીન નંબર R.C. બુક મુજબ વાહનમાં અમોએ ચેક કરીને લીધેલ છે.
    આ વાહન R.T.O. માં ટ્રાન્સફર કરવાની જવાબદારી મારી રહે છે. જો તેમાં હું કસૂર કરું તો તે અંગેની વેચાણ આપવાની કોઈપણ પ્રકારની જવાબદારી રહેતી નથી, તેવી સ્પષ્ટ સમજૂતી કરવામાં આવી છે.
  </div>

  <div class="lbl" style="left:42px; top:871px; font-size:11.3px;">બાકી રહેતી રકમ</div>
  <div class="line-slot" style="left:138px; top:887px; width:58px;"></div>
  <div class="lbl" style="left:202px; top:871px; font-size:11.3px;">દિવસમાં તા.</div>
  <div class="line-slot" style="left:264px; top:887px; width:128px;"></div>
  <div class="lbl" style="left:400px; top:871px; font-size:11.3px;">વાર</div>
  <div class="line-slot" style="left:430px; top:887px; width:120px;"></div>
  <div class="lbl" style="left:558px; top:871px; font-size:11.3px;">સુધીમાં તમોએ મારે આપી</div>
  <div class="lbl" style="left:42px; top:897px; font-size:10.9px;">દેવાની રહેશે. જો તેમાં હું કસૂરવાર થાઉં તો મારે તમોને વાહન પરત આપી દેવાનું રહેશે અને તેમાં જે નુકશાની આવે તે મારે ભોગવવાની રહેશે.</div>

  <!-- Bottom 9 Proofread Gujarati Rules Box -->
  <div class="rules-box">
    <div class="rules-side">વિશેષ<br/>નોંધ<br/><span style="font-size:10px;opacity:0.9;margin-top:2px;">નિયમો</span></div>
    <div class="rules-body">${rulesText}</div>
  </div>

  <!-- Footer Tagline -->
  <div class="footer-tagline">વિશ્વાસનું પ્રતિક</div>
</div>
</body>
</html>`;
}

async function main() {
  const chrome = await findChrome();
  let logoDataUri = '';
  try {
    const logoBytes = await fs.readFile(LOGO_PATH);
    logoDataUri = `data:image/png;base64,${logoBytes.toString('base64')}`;
  } catch {}

  await fs.mkdir(path.dirname(HTML_OUT), { recursive: true });
  await fs.mkdir(path.dirname(PNG_OUT), { recursive: true });

  const html = buildHtml(logoDataUri);
  await fs.writeFile(HTML_OUT, html, 'utf8');

  const url = pathToFileURL(HTML_OUT).href;
  console.log(`Using browser: ${chrome}`);
  await execFileAsync(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--window-size=${BG_WIDTH_PX},${BG_HEIGHT_PX}`,
    '--force-device-scale-factor=3',
    '--virtual-time-budget=2000',
    `--screenshot=${PNG_OUT}`,
    url,
  ]);

  const stat = await fs.stat(PNG_OUT);
  console.log(`Rendered ${PNG_OUT} (${Math.round(stat.size / 1024)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
