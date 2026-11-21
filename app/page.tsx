import type { Metadata } from "next";
import { HomeClient } from "@/app/HomeClient";

export const instant = false;

type PageProps = {
  searchParams: Promise<{ s?: string; w?: string }>;
};

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const params = await searchParams;
  const s = params.s;
  const wishId = s ? parseInt(s, 10) : NaN;

  const base: Metadata = {
    title: "산타 수염 뽑기",
    description: "올해 산타는 수염이 뽑히면 소원을 들어줍니다",
    openGraph: {
      title: "산타 수염 뽑기",
      description: "올해 산타는 수염이 뽑히면 소원을 들어줍니다",
      type: "website",
    },
    twitter: { card: "summary_large_image" },
  };

  if (!isNaN(wishId) && wishId > 0) {
    const cardUrl = `/api/card?n=${wishId}`;
    return {
      ...base,
      openGraph: {
        ...base.openGraph,
        images: [{ url: cardUrl, width: 1200, height: 630 }],
      },
      twitter: { card: "summary_large_image", images: [cardUrl] },
    };
  }

  return base;
}

export default async function Page({ searchParams }: PageProps) {
  const params = await searchParams;
  const s = params.s;
  const shareFrom = s ? parseInt(s, 10) : null;

  return (
    <HomeClient shareFrom={!shareFrom || isNaN(shareFrom) ? null : shareFrom} />
  );
}
