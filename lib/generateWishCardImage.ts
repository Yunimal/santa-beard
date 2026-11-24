const UI   = "'Pretendard Variable', 'Pretendard', sans-serif";
const HAND = "GaeguLetter";

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    if (!para) { lines.push(""); continue; }
    let line = "";
    for (const ch of para) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxW && line.length > 0) {
        lines.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

function statInfo(
  serverPct: number | null,
  localVal: number
): { filledCells: number; pctLabel: string } {
  if (serverPct !== null) {
    const isHigh = serverPct <= 50;
    const displayPct = isHigh ? serverPct : 100 - serverPct;
    const pctLabel = isHigh ? `상위 ${displayPct}%` : `하위 ${displayPct}%`;
    const filledCells = Math.max(1, Math.min(10, Math.round((100 - serverPct) / 10)));
    return { filledCells, pctLabel };
  }
  const isHigh = localVal > 0.5;
  const pct = isHigh
    ? Math.max(1, Math.round((1 - localVal) * 100))
    : Math.max(1, Math.round(localVal * 100));
  const pctLabel = isHigh ? `상위 ${pct}%` : `하위 ${pct}%`;
  const filledCells = Math.max(1, Math.min(10, Math.round(localVal * 10)));
  return { filledCells, pctLabel };
}

function roundedPath(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y,     x + w, y + r,     r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x,      y + h, x,       y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x,      y,     x + r,   y,         r);
  ctx.closePath();
}

export async function generateWishCardImage({
  wishId,
  wishText,
  wishType,
  thickPct,
  curlPct,
  strandThickness,
  strandCurl,
}: {
  wishId: number | null;
  wishText: string;
  wishType: string | null;
  thickPct: number | null;
  curlPct: number | null;
  strandThickness: number;
  strandCurl: number;
}): Promise<Blob> {
  const gaeguFace = new FontFace(HAND, "url(/fonts/Gaegu-Regular.woff2) format('woff2'), url(/fonts/Gaegu-Regular.ttf) format('truetype')");
  await gaeguFace.load();
  document.fonts.add(gaeguFace);
  await document.fonts.ready;

  const W = 1080;
  const H = 1350;

  const canvas = document.createElement("canvas");
  canvas.width  = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // ── Background ───────────────────────────────────────────────────────────
  ctx.fillStyle = "#fdf8ef";
  ctx.fillRect(0, 0, W, H);

  // ── Ruled lines ──────────────────────────────────────────────────────────
  ctx.strokeStyle = "rgba(165,140,100,0.11)";
  ctx.lineWidth = 1.5;
  for (let ly = 80; ly < H - 56; ly += 70) {
    ctx.beginPath();
    ctx.moveTo(44, ly);
    ctx.lineTo(W - 44, ly);
    ctx.stroke();
  }

  // ── RECEIPT DIMENSIONS ───────────────────────────────────────────────────
  const RX    = 60;           // receipt card x
  const RY    = 72;           // receipt card y
  const RW    = W - 120;      // receipt card width = 960
  const RPADX = 44;           // inner horizontal padding
  const RINNERW = RW - RPADX * 2; // 872

  const TYPE_SIZE = 52;
  const TYPE_LH   = TYPE_SIZE * 1.35;

  ctx.font = `${TYPE_SIZE}px ${HAND}`;
  const typeLines  = wrapText(ctx, wishType ?? "", RINNERW).slice(0, 2);
  const typeLinesH = typeLines.length * TYPE_LH;

  const HEADER_SIZE   = 36;
  const HEADER_GAP    = 12;
  const TYPE_PRE_GAP  = 8;
  const TYPE_POST_GAP = 20;
  const DIV_GAP       = 16;
  const BAR_H         = 22;
  const BAR_GAP       = 10;
  const RPADT         = 28;
  const RPADB         = 28;

  const typeBlockH = typeLinesH > 0 ? (TYPE_PRE_GAP + typeLinesH + TYPE_POST_GAP) : 0;
  const RH = Math.ceil(
    RPADT
    + HEADER_SIZE + HEADER_GAP
    + typeBlockH
    + DIV_GAP + 1 + DIV_GAP
    + BAR_H + BAR_GAP + BAR_H
    + DIV_GAP + 1 + DIV_GAP
    + RPADB
  );

  // ── Receipt card ─────────────────────────────────────────────────────────
  ctx.fillStyle = "#fffcf5";
  roundedPath(ctx, RX, RY, RW, RH, 20);
  ctx.fill();

  ctx.save();
  ctx.strokeStyle = "rgba(165,140,100,0.22)";
  ctx.lineWidth = 1.5;
  roundedPath(ctx, RX, RY, RW, RH, 20);
  ctx.stroke();
  ctx.restore();

  // ── Receipt content ───────────────────────────────────────────────────────
  const rix  = RX + RPADX;
  const rix2 = RX + RW - RPADX;
  let ry = RY + RPADT;

  // "산타의 N번째 수염"
  ctx.textAlign    = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font      = `${HEADER_SIZE}px ${UI}`;
  ctx.fillStyle = "#a08060";
  ctx.fillText(`산타의 ${(wishId ?? 1).toLocaleString()}번째 수염`, W / 2, ry + HEADER_SIZE);
  ry += HEADER_SIZE + HEADER_GAP;

  // Type name
  if (typeLines.length > 0) {
    ry += TYPE_PRE_GAP;
    ctx.font      = `${TYPE_SIZE}px ${HAND}`;
    ctx.fillStyle = "#3d2b1f";
    for (const line of typeLines) {
      ctx.fillText(line, W / 2, ry + TYPE_SIZE);
      ry += TYPE_LH;
    }
    ry += TYPE_POST_GAP;
  }

  // Divider 1
  ctx.save();
  ctx.setLineDash([12, 9]);
  ctx.strokeStyle = "rgba(165,140,100,0.42)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rix,  ry + DIV_GAP);
  ctx.lineTo(rix2, ry + DIV_GAP);
  ctx.stroke();
  ctx.restore();
  ry += DIV_GAP + 1 + DIV_GAP;

  // Stat bars
  const thick = statInfo(thickPct, strandThickness);
  const curl  = statInfo(curlPct,  strandCurl);

  const LABEL_W    = 68;
  const PCT_W      = 112;
  const BARX_CELLS = rix + LABEL_W + 12;
  const BARW_CELLS = RINNERW - LABEL_W - PCT_W - 24;
  const NUM_CELLS  = 10;
  const CELL_GAP   = 5;
  const CELL_W     = (BARW_CELLS - (NUM_CELLS - 1) * CELL_GAP) / NUM_CELLS;

  const drawBar = (barY: number, label: string, filledCells: number, pctLabel: string) => {
    ctx.textAlign    = "left";
    ctx.textBaseline = "middle";
    ctx.font      = `bold 28px ${UI}`;
    ctx.fillStyle = "#5a3e2b";
    ctx.fillText(label, rix, barY + BAR_H / 2);

    for (let i = 0; i < NUM_CELLS; i++) {
      const cx = BARX_CELLS + i * (CELL_W + CELL_GAP);
      ctx.fillStyle = i < filledCells ? "#5a3e2b" : "rgba(90,62,43,0.15)";
      ctx.fillRect(cx, barY, CELL_W, BAR_H);
    }

    ctx.textAlign    = "right";
    ctx.textBaseline = "middle";
    ctx.font      = `26px ${UI}`;
    ctx.fillStyle = "#7a6a55";
    ctx.fillText(pctLabel, rix2, barY + BAR_H / 2);

    ctx.textBaseline = "alphabetic";
  };

  drawBar(ry, "굵기", thick.filledCells, thick.pctLabel);
  ry += BAR_H + BAR_GAP;
  drawBar(ry, "곱슬", curl.filledCells,  curl.pctLabel);
  ry += BAR_H;

  // Divider 2
  ctx.save();
  ctx.setLineDash([12, 9]);
  ctx.strokeStyle = "rgba(165,140,100,0.42)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(rix,  ry + DIV_GAP);
  ctx.lineTo(rix2, ry + DIV_GAP);
  ctx.stroke();
  ctx.restore();

  // ── WISH SECTION ─────────────────────────────────────────────────────────
  const WISH_START_Y  = RY + RH + 60;
  const FOOTER_Y      = H - 52;
  const WISH_PAD_X    = 88;
  const WISH_W        = W - WISH_PAD_X * 2;
  const LABEL2_SIZE   = 32;
  const LABEL2_GAP    = 20;
  const wishTextStartY = WISH_START_Y + LABEL2_SIZE + LABEL2_GAP;
  const wishMaxH       = FOOTER_Y - wishTextStartY - 24;

  ctx.textAlign    = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font      = `${LABEL2_SIZE}px ${UI}`;
  ctx.fillStyle = "#b09070";
  ctx.fillText("나의 소원", WISH_PAD_X, WISH_START_Y + LABEL2_SIZE);

  // Dynamic font size for wish text
  let fontSize = 54;
  let wishLines: string[] = [];
  while (fontSize >= 28) {
    ctx.font = `${fontSize}px ${HAND}`;
    wishLines = wrapText(ctx, wishText, WISH_W);
    if (wishLines.length * fontSize * 1.65 <= wishMaxH) break;
    fontSize -= 4;
  }

  ctx.font      = `${fontSize}px ${HAND}`;
  ctx.fillStyle = "#2d1a0e";
  let wy = wishTextStartY;
  for (const line of wishLines) {
    ctx.fillText(line, WISH_PAD_X, wy + fontSize);
    wy += fontSize * 1.65;
  }

  // ── Footer ───────────────────────────────────────────────────────────────
  const rawUrl  = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const siteUrl = rawUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (siteUrl) {
    ctx.textAlign    = "center";
    ctx.textBaseline = "alphabetic";
    ctx.font      = `26px ${UI}`;
    ctx.fillStyle = "#c8b49a";
    ctx.fillText(siteUrl, W / 2, FOOTER_Y);
  }

  // ── Dev preview ──────────────────────────────────────────────────────────
  if (process.env.NODE_ENV === "development") {
    const overlay = document.createElement("div");
    overlay.style.cssText =
      "position:fixed;inset:0;background:rgba(0,0,0,0.78);z-index:99999;" +
      "display:flex;align-items:center;justify-content:center;cursor:pointer;";
    const img = document.createElement("img");
    img.src = canvas.toDataURL("image/png");
    img.style.cssText =
      "max-width:88vw;max-height:88vh;border-radius:10px;" +
      "box-shadow:0 6px 40px rgba(0,0,0,0.6);";
    overlay.appendChild(img);
    overlay.addEventListener("click", () => overlay.remove());
    document.body.appendChild(overlay);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))),
      "image/png"
    );
  });
}
