const UI = "'Pretendard Variable', 'Pretendard', sans-serif";
const HAND = "GaeguLetter";

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number
): string[] {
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

export async function generateLetterImage({
  wishText,
  replyText,
}: {
  wishText: string;
  replyText: string;
}): Promise<Blob> {
  // Load Gaegu from local file — avoids cross-origin / font-not-loaded issues
  const gaeguFace = new FontFace(HAND, "url(/fonts/Gaegu-Regular.woff2) format('woff2'), url(/fonts/Gaegu-Regular.ttf) format('truetype')");
  await gaeguFace.load();
  document.fonts.add(gaeguFace);
  // Also wait for Pretendard (loaded via CDN in layout.tsx) to settle
  await document.fonts.ready;

  const W = 1080;
  const H = 1350;
  const PAD_X = 88;
  const PAD_Y = 92;
  const CONTENT_W = W - PAD_X * 2;
  const LABEL_SIZE = 32;
  // height consumed by labels, gaps, divider, and footer
  const FIXED_H = (LABEL_SIZE + 18) + 40 + 40 + (LABEL_SIZE + 18) + 60;
  const TEXT_BUDGET = H - PAD_Y * 2 - FIXED_H;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // Pick largest font size where all text fits
  let fontSize = 52;
  let wishLines: string[] = [];
  let replyLines: string[] = [];
  while (fontSize >= 26) {
    ctx.font = `${fontSize}px ${HAND}`;
    wishLines = wrapText(ctx, wishText, CONTENT_W);
    replyLines = wrapText(ctx, replyText, CONTENT_W);
    const textH =
      wishLines.length * fontSize * 1.65 + replyLines.length * fontSize * 1.75;
    if (textH <= TEXT_BUDGET) break;
    fontSize -= 4;
  }
  const LH_WISH = fontSize * 1.65;
  const LH_REPLY = fontSize * 1.75;

  // ── Background ──────────────────────────────────────────────────────────
  ctx.fillStyle = "#fdf8ef";
  ctx.fillRect(0, 0, W, H);

  // ── Ruled lines ─────────────────────────────────────────────────────────
  const LINE_STEP = 70;
  ctx.strokeStyle = "rgba(165,140,100,0.13)";
  ctx.lineWidth = 1.5;
  for (let ly = PAD_Y + 24; ly < H - PAD_Y + 20; ly += LINE_STEP) {
    ctx.beginPath();
    ctx.moveTo(PAD_X - 24, ly);
    ctx.lineTo(W - PAD_X + 24, ly);
    ctx.stroke();
  }

  // ── Content ─────────────────────────────────────────────────────────────
  let y = PAD_Y;

  // Label: 나의 소원
  ctx.font = `${LABEL_SIZE}px ${UI}`;
  ctx.fillStyle = "#b09070";
  ctx.fillText("나의 소원", PAD_X, y + LABEL_SIZE);
  y += LABEL_SIZE + 18;

  // Wish body
  ctx.font = `${fontSize}px ${HAND}`;
  ctx.fillStyle = "#2d1a0e";
  for (const line of wishLines) {
    ctx.fillText(line, PAD_X, y + fontSize);
    y += LH_WISH;
  }
  y += 40;

  // Dashed divider
  ctx.save();
  ctx.setLineDash([14, 11]);
  ctx.strokeStyle = "rgba(165,140,100,0.42)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(PAD_X, y);
  ctx.lineTo(W - PAD_X, y);
  ctx.stroke();
  ctx.restore();
  y += 40;

  // Label: 답장
  ctx.font = `${LABEL_SIZE}px ${UI}`;
  ctx.fillStyle = "#b09070";
  ctx.fillText("모르는 산타가 보내준 답장", PAD_X, y + LABEL_SIZE);
  y += LABEL_SIZE + 18;

  // Reply body
  ctx.font = `${fontSize}px ${HAND}`;
  ctx.fillStyle = "#2d1a0e";
  for (const line of replyLines) {
    ctx.fillText(line, PAD_X, y + fontSize);
    y += LH_REPLY;
  }

  // Footer
  ctx.font = `26px ${UI}`;
  ctx.fillStyle = "#c8b49a";
  ctx.textAlign = "center";
  ctx.fillText("산타 수염 뽑기", W / 2, H - PAD_Y + 8);
  ctx.textAlign = "left";

  // ── Dev preview ─────────────────────────────────────────────────────────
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
