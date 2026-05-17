export type AssetCategory = "svg" | "image" | "pngSequence";

interface BaseAsset {
  id: string;
  name: string;
  category: AssetCategory;
  thumbnail: string;
}

export interface SvgAsset extends BaseAsset {
  category: "svg";
  src: string;
}

export interface ImageAsset extends BaseAsset {
  category: "image";
  src: string;
}

export interface PngSequenceAsset extends BaseAsset {
  category: "pngSequence";
  folder: string;
  filePrefix: string;
  startFrame: number;
  pixelated?: boolean;
  frameCount: number;
}

export type Asset = SvgAsset | ImageAsset | PngSequenceAsset;

export const ASSET_REGISTRY: Asset[] = [
  // SVGs
  {
    id: "vercel-logotype",
    name: "Vercel Logotype",
    category: "svg",
    thumbnail: "/svg/vercel-logotype.svg",
    src: "/svg/vercel-logotype.svg",
  },
  {
    id: "ship-ldn-logo-svg",
    name: "Ship LDN Logo",
    category: "svg",
    thumbnail: "/svg/ship-ldn-logo.svg",
    src: "/svg/ship-ldn-logo.svg",
  },
  {
    id: "vercel-ship-logo-svg",
    name: "Vercel Ship Logo",
    category: "svg",
    thumbnail: "/svg/vercel-ship-logo.svg",
    src: "/svg/vercel-ship-logo.svg",
  },
  {
    id: "vercel-ship-26-svg",
    name: "Vercel + Ship 26 Lockup",
    category: "svg",
    thumbnail: "/svg/vercel-ship-26.svg",
    src: "/svg/vercel-ship-26.svg",
  },
  {
    id: "ship-berlin-svg",
    name: "Ship Berlin",
    category: "svg",
    thumbnail: "/svg/ship-berlin.svg",
    src: "/svg/ship-berlin.svg",
  },
  {
    id: "ship-newyork-svg",
    name: "Ship New York",
    category: "svg",
    thumbnail: "/svg/ship-newyork.svg",
    src: "/svg/ship-newyork.svg",
  },
  {
    id: "ship-sanfrancisco-svg",
    name: "Ship San Francisco",
    category: "svg",
    thumbnail: "/svg/ship-sanfrancisco.svg",
    src: "/svg/ship-sanfrancisco.svg",
  },
  {
    id: "ship-sydney-svg",
    name: "Ship Sydney",
    category: "svg",
    thumbnail: "/svg/ship-sydney.svg",
    src: "/svg/ship-sydney.svg",
  },

  // Images — auto-populated from /public/img
  { id: "img-alex-holt", name: "Alex Holt", category: "image", thumbnail: "/img/alex-holt.png", src: "/img/alex-holt.png" },
  { id: "img-aydrian-howard-auth0", name: "Aydrian Howard Auth0", category: "image", thumbnail: "/img/aydrian_howard_auth0.png", src: "/img/aydrian_howard_auth0.png" },
  { id: "img-g", name: "G", category: "image", thumbnail: "/img/g.png", src: "/img/g.png" },
  { id: "img-guillermo-rauch", name: "Guillermo Rauch", category: "image", thumbnail: "/img/guillermo-rauch.png", src: "/img/guillermo-rauch.png" },
  { id: "img-jeanne", name: "Jeanne", category: "image", thumbnail: "/img/jeanne.png", src: "/img/jeanne.png" },
  { id: "img-kathryn", name: "Kathryn", category: "image", thumbnail: "/img/kathryn.png", src: "/img/kathryn.png" },
  { id: "img-malavika-tadeusz-vercel", name: "Malavika Tadeusz Vercel", category: "image", thumbnail: "/img/malavika_tadeusz_vercel.png", src: "/img/malavika_tadeusz_vercel.png" },
  { id: "img-malte", name: "Malte", category: "image", thumbnail: "/img/malte.png", src: "/img/malte.png" },
  { id: "img-matan", name: "Matan", category: "image", thumbnail: "/img/matan.avif", src: "/img/matan.avif" },
  { id: "img-michal-pierzchala-callstack", name: "Michal Pierzchala Callstack", category: "image", thumbnail: "/img/michal_pierzchala_callstack.png", src: "/img/michal_pierzchala_callstack.png" },
  { id: "img-mike-taylor-deepmind", name: "Mike Taylor Deepmind", category: "image", thumbnail: "/img/mike_taylor_deepmind.png", src: "/img/mike_taylor_deepmind.png" },
  { id: "img-promo-speakers-1", name: "Promo Speakers 1", category: "image", thumbnail: "/img/Promo-Speakers-1.png", src: "/img/Promo-Speakers-1.png" },
  { id: "img-promo-speakers-2", name: "Promo Speakers 2", category: "image", thumbnail: "/img/Promo-Speakers-2.png", src: "/img/Promo-Speakers-2.png" },
  { id: "img-promo-speakers-3", name: "Promo Speakers 3", category: "image", thumbnail: "/img/Promo-Speakers-3.png", src: "/img/Promo-Speakers-3.png" },
  { id: "img-promo-speakers-4", name: "Promo Speakers 4", category: "image", thumbnail: "/img/Promo-Speakers-4.png", src: "/img/Promo-Speakers-4.png" },
  { id: "img-promo-speakers-5", name: "Promo Speakers 5", category: "image", thumbnail: "/img/Promo-Speakers-5.png", src: "/img/Promo-Speakers-5.png" },
  { id: "img-ryan-coyne-serhant", name: "Ryan Coyne Serhant", category: "image", thumbnail: "/img/ryan_coyne_serhant.png", src: "/img/ryan_coyne_serhant.png" },
  { id: "img-ship-26-logo", name: "Ship 26 Logo", category: "image", thumbnail: "/img/ship-26-logo.png", src: "/img/ship-26-logo.png" },
  { id: "img-ship-ldn-logo", name: "Ship LDN Logo", category: "image", thumbnail: "/img/ship-ldn-logo.png", src: "/img/ship-ldn-logo.png" },
  { id: "img-speaker-image", name: "Speaker Image", category: "image", thumbnail: "/img/Speaker Image.png", src: "/img/Speaker Image.png" },
  { id: "img-sprite-head", name: "Sprite Head", category: "image", thumbnail: "/img/sprite-head.png", src: "/img/sprite-head.png" },
  { id: "img-tom-vercel", name: "Tom Vercel", category: "image", thumbnail: "/img/tom_vercel.png", src: "/img/tom_vercel.png" },

  // PNG Sequences — Ship 26 logo reveals
  {
    id: "ship-26-reveal-hold",
    name: "Ship 26 Reveal HOLD",
    category: "pngSequence",
    thumbnail: "/png-seqs/Ship26-reveal-hold-v1/Ship 26 DM 3000.png",
    folder: "/png-seqs/Ship26-reveal-hold-v1",
    filePrefix: "Ship 26 DM ",
    startFrame: 3000,
    frameCount: 46,
  },
  {
    id: "ship-26-reveal-out",
    name: "Ship 26 Reveal OUT",
    category: "pngSequence",
    thumbnail: "/png-seqs/Ship26-reveal-v2/Ship 26 DM 3000.png",
    folder: "/png-seqs/Ship26-reveal-v2",
    filePrefix: "Ship 26 DM ",
    startFrame: 3000,
    frameCount: 57,
  },
  {
    id: "ship-26-reveal-ldn",
    name: "Ship 26 Reveal — London",
    category: "pngSequence",
    thumbnail: "/png-seqs/shipLND_1/Ship 26 DM 400.png",
    folder: "/png-seqs/shipLND_1",
    filePrefix: "Ship 26 DM ",
    startFrame: 400,
    frameCount: 67,
  },
  {
    id: "ship-26-reveal-nyc",
    name: "Ship 26 Reveal — NYC",
    category: "pngSequence",
    thumbnail: "/png-seqs/ship26-logo-nyc-v1/Ship 26 PNG Export NYC0.png",
    folder: "/png-seqs/ship26-logo-nyc-v1",
    filePrefix: "Ship 26 PNG Export NYC",
    startFrame: 0,
    frameCount: 70,
  },
  {
    id: "ship-26-reveal-ber",
    name: "Ship 26 Reveal — Berlin",
    category: "pngSequence",
    thumbnail: "/png-seqs/ship26-logo-ber-v1/Ship 26 PNG Export BER0.png",
    folder: "/png-seqs/ship26-logo-ber-v1",
    filePrefix: "Ship 26 PNG Export BER",
    startFrame: 0,
    frameCount: 70,
  },
  {
    id: "ship-26-reveal-sf",
    name: "Ship 26 Reveal — San Francisco",
    category: "pngSequence",
    thumbnail: "/png-seqs/ship26-logo-sf-v1/Ship 26 PNG Export SF0.png",
    folder: "/png-seqs/ship26-logo-sf-v1",
    filePrefix: "Ship 26 PNG Export SF",
    startFrame: 0,
    frameCount: 70,
  },
  {
    id: "ship-26-reveal-syd",
    name: "Ship 26 Reveal — Sydney",
    category: "pngSequence",
    thumbnail: "/png-seqs/ship26-logo-syd-v1/Ship 26 PNG Export SYD0.png",
    folder: "/png-seqs/ship26-logo-syd-v1",
    filePrefix: "Ship 26 PNG Export SYD",
    startFrame: 0,
    frameCount: 70,
  },

  // PNG Sequences — Agent
  {
    id: "agent-jump",
    name: "Agent: Jump",
    category: "pngSequence",
    thumbnail: "/png-seqs/agent/Jump/Bot_jump1.png",
    folder: "/png-seqs/agent/Jump",
    filePrefix: "Bot_jump",
    startFrame: 1,
    frameCount: 20,
    pixelated: true,
  },
  {
    id: "agent-waving-idle",
    name: "Agent: Waving",
    category: "pngSequence",
    thumbnail: "/png-seqs/agent/Waving/Bot_IdleHi1.png",
    folder: "/png-seqs/agent/Waving",
    filePrefix: "Bot_IdleHi",
    startFrame: 1,
    frameCount: 8,
    pixelated: true,
  },
  {
    id: "agent-waving-join",
    name: "Agent: Join Waving",
    category: "pngSequence",
    thumbnail: "/png-seqs/agent/Waving/Bot_joinHi1.png",
    folder: "/png-seqs/agent/Waving",
    filePrefix: "Bot_joinHi",
    startFrame: 1,
    frameCount: 8,
    pixelated: true,
  },
];

export function getAssetsByCategory<T extends AssetCategory>(
  category: T,
): Extract<Asset, { category: T }>[] {
  return ASSET_REGISTRY.filter(
    (a): a is Extract<Asset, { category: T }> => a.category === category,
  );
}
