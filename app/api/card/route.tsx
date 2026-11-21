import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { readFile } from 'fs/promises';
import path from 'path';

const CREAM = '#fdf8ef';
const BROWN = '#5a3e2b';
const MUTED = '#a08060';
const RED = '#c0392b';

let fontCache: ArrayBuffer | null = null;
async function getFont(): Promise<ArrayBuffer | null> {
  if (fontCache) return fontCache;
  try {
    const buf = await readFile(path.join(process.cwd(), 'public', 'fonts', 'Gaegu-Regular.ttf'));
    fontCache = buf.buffer as ArrayBuffer;
    return fontCache;
  } catch {
    return null;
  }
}

function thickLabel(pct: number) {
  return pct <= 50 ? `굵기 상위 ${pct}%` : `굵기 하위 ${100 - pct}%`;
}
function curlLabel(pct: number) {
  return pct <= 50 ? `곱슬거림 상위 ${pct}%` : `곱슬거림 하위 ${100 - pct}%`;
}

function DefaultCard({ font }: { font: ArrayBuffer | null }) {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%', height: '100%',
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          background: CREAM, fontFamily: font ? 'Gaegu' : 'serif',
        }}
      >
        <div style={{ display: 'flex', fontSize: 44, color: BROWN, marginBottom: 32 }}>
          산타의 수염을 뽑아보세요
        </div>
        <div style={{ display: 'flex', fontSize: 56, color: RED, fontWeight: 700 }}>
          너는 무슨 수염이야?
        </div>
      </div>
    ),
    {
      width: 1200, height: 630,
      fonts: font ? [{ name: 'Gaegu', data: font, weight: 400 }] : [],
    }
  );
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const n = searchParams.get('n');
  const wishId = n ? parseInt(n, 10) : NaN;

  const font = await getFont();

  if (isNaN(wishId) || wishId <= 0) {
    return DefaultCard({ font });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
  );

  const { data: wish } = await supabase
    .from('wishes')
    .select('id, wish_type, thickness, curl, status')
    .eq('id', wishId)
    .single();

  if (!wish || wish.status === 'blocked' || wish.status === 'crisis') {
    return DefaultCard({ font });
  }

  const [totalRes, thickerRes, curlierRes] = await Promise.all([
    supabase.from('wishes').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('wishes').select('id', { count: 'exact', head: true }).eq('status', 'active').gt('thickness', wish.thickness),
    supabase.from('wishes').select('id', { count: 'exact', head: true }).eq('status', 'active').gt('curl', wish.curl),
  ]);

  const total = totalRes.count ?? 1;
  const tPct = Math.max(1, Math.round(((thickerRes.count ?? 0) / total) * 100));
  const cPct = Math.max(1, Math.round(((curlierRes.count ?? 0) / total) * 100));

  const displayId = Number(wish.id).toLocaleString('ko-KR');
  const wishTypeLine = wish.wish_type as string | null;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%', height: '100%',
          display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          background: CREAM, fontFamily: font ? 'Gaegu' : 'serif',
          position: 'relative',
        }}
      >
        {/* 편지지 줄 */}
        <div
          style={{
            position: 'absolute', inset: 0,
            backgroundImage: 'repeating-linear-gradient(transparent, transparent 39px, rgba(165,140,100,0.15) 39px, rgba(165,140,100,0.15) 40px)',
            backgroundPosition: '0 40px',
          }}
        />

        <div
          style={{
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', gap: 20, zIndex: 1,
            padding: '0 80px', textAlign: 'center',
          }}
        >
          <div style={{ display: 'flex', fontSize: 38, color: BROWN, letterSpacing: '-0.01em' }}>
            산타의 {displayId}번째 수염
          </div>

          {wishTypeLine && (
            <div style={{ display: 'flex', fontSize: 30, color: BROWN }}>
              {wishTypeLine}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontSize: 24, color: MUTED }}>
            <span>{thickLabel(tPct)}</span>
            <span>{curlLabel(cPct)}</span>
          </div>

          <div style={{ display: 'flex', fontSize: 56, color: RED, marginTop: 16 }}>
            너는 무슨 수염이야?
          </div>
        </div>
      </div>
    ),
    {
      width: 1200, height: 630,
      fonts: font ? [{ name: 'Gaegu', data: font, weight: 400 }] : [],
    }
  );
}
