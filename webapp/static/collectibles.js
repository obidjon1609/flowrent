// Collectibles & Animated Emoji SVG Engine for FStars
// GPU-friendly CSS animations + unique per-instance gradient/pattern IDs

let svgUid = 0;
function nextUid(prefix) {
  svgUid = (svgUid + 1) % 1000000;
  return `${prefix}-${svgUid}`;
}

export function escapeAttr(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Render an animated vector emoji by key.
 * Keys: star, stars, diamond, trophy, smm, rocket, bear, rose, cake, ring, gift, ton, medal1, medal2, medal3, crown
 */
export function renderAnimatedEmoji(key = "star", extraClass = "") {
  const k = String(key || "star").toLowerCase();
  const g1 = nextUid("g1");
  const g2 = nextUid("g2");
  const cls = `anim-emoji anim-${k} ${extraClass}`.trim();

  switch (k) {
    case "star":
    case "stars": {
      return `
        <span class="${cls}" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="32" height="32" fill="none">
            <defs>
              <linearGradient id="${g1}" x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFF3A1"/>
                <stop offset="50%" stop-color="#FFCA28"/>
                <stop offset="100%" stop-color="#F59E0B"/>
              </linearGradient>
              <linearGradient id="${g2}" x1="24" y1="6" x2="24" y2="40" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.7"/>
                <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
              </linearGradient>
            </defs>
            <path class="em-sparkle" d="M39 7l1.3 3.2L43.5 11.5l-3.2 1.3L39 16l-1.3-3.2-3.2-1.3 3.2-1.3L39 7z" fill="#FFE082"/>
            ${k === "stars" ? `<path class="em-sparkle em-delay" d="M9 11l1 2.4 2.4 1-2.4 1-1 2.4-1-2.4-2.4-1 2.4-1 1-2.4z" fill="#FCD34D"/>` : ""}
            <path class="em-main" d="M24 5.5l5.4 11.4 12.6 1.7-9.2 8.8 2.3 12.5L24 33.8l-11.1 6.1 2.3-12.5-9.2-8.8 12.6-1.7L24 5.5z" fill="url(#${g1})" stroke="#B45309" stroke-width="1.4" stroke-linejoin="round"/>
            <path d="M24 8.5l4 8.5 9.2 1.3-6.6 6.2 1.5 8.5L24 28.8V8.5z" fill="url(#${g2})"/>
          </svg>
        </span>
      `;
    }

    case "diamond":
    case "ton": {
      const isTon = k === "ton";
      return `
        <span class="${cls}" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="32" height="32" fill="none">
            <defs>
              <linearGradient id="${g1}" x1="8" y1="8" x2="40" y2="42" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="${isTon ? "#7DD3FC" : "#A5F3FC"}"/>
                <stop offset="55%" stop-color="${isTon ? "#0EA5E9" : "#38BDF8"}"/>
                <stop offset="100%" stop-color="${isTon ? "#0369A1" : "#6366F1"}"/>
              </linearGradient>
            </defs>
            <g class="em-main">
              <polygon points="14,9 34,9 43,19 24,41 5,19" fill="url(#${g1})" stroke="#0284C7" stroke-width="1.4" stroke-linejoin="round"/>
              <polygon points="14,9 34,9 29,19 19,19" fill="#FFFFFF" fill-opacity="0.38"/>
              <polygon points="19,19 29,19 24,41" fill="#FFFFFF" fill-opacity="0.18"/>
              <path d="M5 19h38M14 9l5 10M34 9l-5 10" stroke="#E0F2FE" stroke-width="1.2" stroke-opacity="0.7"/>
            </g>
            <circle class="em-sparkle" cx="37" cy="11" r="2.2" fill="#E0F2FE"/>
          </svg>
        </span>
      `;
    }

    case "rocket": {
      return `
        <span class="${cls}" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="32" height="32" fill="none">
            <defs>
              <linearGradient id="${g1}" x1="14" y1="6" x2="36" y2="38" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FFFDF8"/>
                <stop offset="100%" stop-color="#CBD5E1"/>
              </linearGradient>
              <linearGradient id="${g2}" x1="14" y1="32" x2="8" y2="44" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FDE047"/>
                <stop offset="100%" stop-color="#EA580C"/>
              </linearGradient>
            </defs>
            <path class="em-flame" d="M16 32c-4 1-7 5-7 9 4 0 8-3 9-7l-2-2z" fill="url(#${g2})"/>
            <g class="em-main">
              <path d="M38 10c-9 0-17 5-22 14l8 8c9-5 14-13 14-22z" fill="url(#${g1})" stroke="#475569" stroke-width="1.4" stroke-linejoin="round"/>
              <path d="M18 22l-7 1-3 5 7 1M26 30l-1 7-5 3-1-7" fill="#EF4444" stroke="#991B1B" stroke-width="1.2" stroke-linejoin="round"/>
              <circle cx="28" cy="20" r="3.6" fill="#38BDF8" stroke="#1E293B" stroke-width="1.3"/>
            </g>
          </svg>
        </span>
      `;
    }

    case "smm": {
      return `
        <span class="${cls}" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="32" height="32" fill="none">
            <defs>
              <linearGradient id="${g1}" x1="8" y1="38" x2="40" y2="10" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#10B981"/>
                <stop offset="100%" stop-color="#059669"/>
              </linearGradient>
            </defs>
            <rect x="7" y="9" width="34" height="30" rx="7" fill="#ECFDF5" stroke="#10B981" stroke-opacity="0.35" stroke-width="1.4"/>
            <path class="em-main" d="M12 31l8-8 6 5 10-12" stroke="url(#${g1})" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
            <path class="em-sparkle" d="M30 16h6v6" stroke="#059669" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </span>
      `;
    }

    case "bear": {
      return `
        <span class="${cls}" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="32" height="32" fill="none">
            <defs>
              <linearGradient id="${g1}" x1="12" y1="8" x2="36" y2="42" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#D99B66"/>
                <stop offset="100%" stop-color="#9A5B2C"/>
              </linearGradient>
            </defs>
            <g class="em-main">
              <circle cx="14" cy="14" r="6" fill="url(#${g1})" stroke="#6B3A18" stroke-width="1.3"/>
              <circle cx="34" cy="14" r="6" fill="url(#${g1})" stroke="#6B3A18" stroke-width="1.3"/>
              <circle cx="14" cy="14" r="2.8" fill="#FDE2C8"/>
              <circle cx="34" cy="14" r="2.8" fill="#FDE2C8"/>
              <ellipse cx="24" cy="26" rx="14" ry="13" fill="url(#${g1})" stroke="#6B3A18" stroke-width="1.4"/>
              <ellipse cx="24" cy="29" rx="6.5" ry="5" fill="#FDE2C8"/>
              <ellipse cx="24" cy="27.2" rx="2.4" ry="1.8" fill="#3E2312"/>
              <circle cx="18.5" cy="22.5" r="1.8" fill="#2A170B"/>
              <circle cx="29.5" cy="22.5" r="1.8" fill="#2A170B"/>
              <path d="M21.5 31c1.2 1.2 3.8 1.2 5 0" stroke="#3E2312" stroke-width="1.4" stroke-linecap="round"/>
            </g>
          </svg>
        </span>
      `;
    }

    case "rose": {
      return `
        <span class="${cls}" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="32" height="32" fill="none">
            <defs>
              <linearGradient id="${g1}" x1="14" y1="8" x2="34" y2="28" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FB7185"/>
                <stop offset="100%" stop-color="#BE123C"/>
              </linearGradient>
            </defs>
            <path d="M24 27v15" stroke="#15803D" stroke-width="2.6" stroke-linecap="round"/>
            <path d="M24 34c-5-2-8 1-8 4 4 1 7 0 8-4zM24 32c5-2 8 1 8 4-4 1-7 0-8-4z" fill="#22C55E" stroke="#15803D" stroke-width="1.1"/>
            <g class="em-main">
              <path d="M15 16c0-5 4-8 9-8s9 3 9 8c0 7-4 12-9 12s-9-5-9-12z" fill="url(#${g1})" stroke="#881337" stroke-width="1.3"/>
              <path d="M19 14c2-2 8-2 10 0M21 18c2 2 5 2 6 0" stroke="#FFE4E6" stroke-width="1.4" stroke-linecap="round"/>
            </g>
          </svg>
        </span>
      `;
    }

    case "cake": {
      return `
        <span class="${cls}" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="32" height="32" fill="none">
            <defs>
              <linearGradient id="${g1}" x1="10" y1="22" x2="38" y2="40" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FDE68A"/>
                <stop offset="100%" stop-color="#D97706"/>
              </linearGradient>
            </defs>
            <path class="em-flame" d="M24 6c2 2.5 2.5 5 0 6.5-2.5-1.5-2-4 0-6.5z" fill="#FB923C" stroke="#EA580C" stroke-width="0.9"/>
            <rect x="22.5" y="13" width="3" height="8" rx="1.2" fill="#F43F5E"/>
            <g class="em-main">
              <rect x="10" y="21" width="28" height="19" rx="5" fill="url(#${g1})" stroke="#92400E" stroke-width="1.3"/>
              <path d="M10 26c3 2.5 5 2.5 7 0s4-2.5 7 0 4 2.5 7 0 4-2.5 7 0v-3c0-1.5-1-2-3-2H13c-2 0-3 .5-3 2v3z" fill="#FFFDF8"/>
              <circle cx="17" cy="22" r="2" fill="#F43F5E"/>
              <circle cx="31" cy="22" r="2" fill="#F43F5E"/>
            </g>
          </svg>
        </span>
      `;
    }

    case "ring": {
      return `
        <span class="${cls}" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="32" height="32" fill="none">
            <defs>
              <linearGradient id="${g1}" x1="12" y1="16" x2="36" y2="42" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FDE047"/>
                <stop offset="100%" stop-color="#CA8A04"/>
              </linearGradient>
            </defs>
            <g class="em-main">
              <circle cx="24" cy="29" r="11" stroke="url(#${g1})" stroke-width="4.5"/>
              <polygon points="18,9 30,9 34,14 24,21 14,14" fill="#7DD3FC" stroke="#0284C7" stroke-width="1.3" stroke-linejoin="round"/>
              <polygon points="18,9 30,9 27,14 21,14" fill="#FFFFFF" fill-opacity="0.65"/>
            </g>
            <circle class="em-sparkle" cx="35" cy="11" r="2" fill="#BAE6FD"/>
          </svg>
        </span>
      `;
    }

    case "trophy":
    case "crown":
    case "medal1":
    case "medal2":
    case "medal3": {
      const palette =
        k === "medal2"
          ? ["#F1F5F9", "#94A3B8", "#475569"]
          : k === "medal3"
          ? ["#FDBA74", "#C2410C", "#7C2D12"]
          : ["#FEF08A", "#EAB308", "#A16207"];
      return `
        <span class="${cls}" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="32" height="32" fill="none">
            <defs>
              <linearGradient id="${g1}" x1="10" y1="8" x2="38" y2="40" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="${palette[0]}"/>
                <stop offset="60%" stop-color="${palette[1]}"/>
                <stop offset="100%" stop-color="${palette[2]}"/>
              </linearGradient>
            </defs>
            <g class="em-main">
              <path d="M15 10h18v11c0 5-4 9-9 9s-9-4-9-9V10z" fill="url(#${g1})" stroke="${palette[2]}" stroke-width="1.4"/>
              <path d="M15 13h-4c0 5 2 8 4 8M33 13h4c0 5-2 8-4 8" stroke="${palette[2]}" stroke-width="1.6" stroke-linecap="round"/>
              <path d="M24 30v7M17 39h14" stroke="${palette[2]}" stroke-width="2.6" stroke-linecap="round"/>
            </g>
            <circle class="em-sparkle" cx="36" cy="9" r="2" fill="#FEF08A"/>
          </svg>
        </span>
      `;
    }

    case "gift":
    default: {
      return `
        <span class="${cls}" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="32" height="32" fill="none">
            <defs>
              <linearGradient id="${g1}" x1="9" y1="18" x2="39" y2="41" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FB7185"/>
                <stop offset="100%" stop-color="#E11D48"/>
              </linearGradient>
            </defs>
            <g class="em-main">
              <rect x="9" y="21" width="30" height="19" rx="4" fill="url(#${g1})" stroke="#9F1239" stroke-width="1.3"/>
              <rect x="7" y="15" width="34" height="7" rx="2.5" fill="#F43F5E" stroke="#9F1239" stroke-width="1.3"/>
              <rect x="21.5" y="15" width="5" height="25" fill="#FDE047"/>
              <path d="M24 15c-4-6-10-5-10-1s6 1 10 1zm0 0c4-6 10-5 10-1s-6 1-10 1z" fill="#FDE047" stroke="#CA8A04" stroke-width="1.1"/>
            </g>
          </svg>
        </span>
      `;
    }
  }
}

/**
 * Render subtle tiled SVG pattern (Naqsh) overlay matching collectible pattern trait.
 */
function renderPatternSvg(patternKey) {
  const pid = nextUid("pat");
  const key = String(patternKey || "stars").toLowerCase();
  let shape = "";

  switch (key) {
    case "arabesque":
      shape = `
        <path d="M16 4c4 4 4 8 0 12-4-4-4-8 0-12zm0 16c4 4 4 8 0 12-4-4-4-8 0-12zM4 16c4-4 8-4 12 0-4 4-8 4-12 0zm16 0c4-4 8-4 12 0-4 4-8 4-12 0z" fill="currentColor"/>
        <circle cx="16" cy="16" r="2.2" fill="currentColor"/>
      `;
      break;
    case "diamonds":
      shape = `
        <polygon points="16,4 26,16 16,28 6,16" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <polygon points="16,10 21,16 16,22 11,16" fill="currentColor"/>
      `;
      break;
    case "crescents":
      shape = `
        <path d="M18 7a8 8 0 100 16 6.2 6.2 0 010-16z" fill="currentColor"/>
        <circle cx="24" cy="12" r="1.6" fill="currentColor"/>
      `;
      break;
    case "crowns":
      shape = `
        <path d="M6 21l3-9 7 5 7-5 3 9H6z" fill="currentColor"/>
        <circle cx="16" cy="9" r="1.5" fill="currentColor"/>
      `;
      break;
    case "hexgrid":
      shape = `
        <polygon points="16,3 27,9.5 27,22.5 16,29 5,22.5 5,9.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <circle cx="16" cy="16" r="2" fill="currentColor"/>
      `;
      break;
    case "stars":
    default:
      shape = `
        <path d="M16 5l2.2 5.4L24 12l-4.5 3.6L21 21l-5-3.2L11 21l1.5-5.4L8 12l5.8-1.6L16 5z" fill="currentColor"/>
      `;
      break;
  }

  return `
    <svg class="nft-pattern-svg" aria-hidden="true">
      <defs>
        <pattern id="${pid}" width="32" height="32" patternUnits="userSpaceOnUse">
          ${shape}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#${pid})"/>
    </svg>
  `;
}

/**
 * Render detailed original vector Collectible Model for Telegram / Fragment NFTs.
 */
function renderNftModelSvg(modelKey, title = "") {
  const m = String(modelKey || "ion_gem").toLowerCase();
  const g1 = nextUid("nftm1");
  const g2 = nextUid("nftm2");

  switch (m) {
    case "plush_pepe":
      return `
        <svg class="nft-model-svg" viewBox="0 0 120 120" fill="none" aria-hidden="true">
          <defs>
            <radialGradient id="${g1}" cx="42%" cy="35%" r="65%">
              <stop offset="0%" stop-color="#86EFAC"/>
              <stop offset="55%" stop-color="#22C55E"/>
              <stop offset="100%" stop-color="#15803D"/>
            </radialGradient>
            <linearGradient id="${g2}" x1="35" y1="22" x2="85" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#FEF08A"/>
              <stop offset="100%" stop-color="#D97706"/>
            </linearGradient>
          </defs>
          <!-- Crown -->
          <path d="M40 34l5-14 15 9 15-9 5 14H40z" fill="url(#${g2})" stroke="#78350F" stroke-width="2" stroke-linejoin="round"/>
          <!-- Frog Head & Plush Cheeks -->
          <circle cx="43" cy="40" r="12" fill="url(#${g1})" stroke="#14532D" stroke-width="2"/>
          <circle cx="77" cy="40" r="12" fill="url(#${g1})" stroke="#14532D" stroke-width="2"/>
          <ellipse cx="60" cy="67" rx="34" ry="28" fill="url(#${g1})" stroke="#14532D" stroke-width="2.2"/>
          <!-- Eyes -->
          <circle cx="44" cy="41" r="7.5" fill="#FFFDF8"/>
          <circle cx="76" cy="41" r="7.5" fill="#FFFDF8"/>
          <circle cx="45.5" cy="41" r="3.6" fill="#1E293B"/>
          <circle cx="74.5" cy="41" r="3.6" fill="#1E293B"/>
          <circle cx="46.8" cy="39.5" r="1.3" fill="#FFFFFF"/>
          <circle cx="75.8" cy="39.5" r="1.3" fill="#FFFFFF"/>
          <!-- Blush & Plush Mouth -->
          <ellipse cx="36" cy="64" rx="5.5" ry="3.2" fill="#FDA4AF" fill-opacity="0.65"/>
          <ellipse cx="84" cy="64" rx="5.5" ry="3.2" fill="#FDA4AF" fill-opacity="0.65"/>
          <ellipse cx="60" cy="75" rx="22" ry="12" fill="#DCFCE7" fill-opacity="0.72"/>
          <path d="M43 66c6 7 28 7 34 0" stroke="#14532D" stroke-width="2.4" stroke-linecap="round"/>
          <!-- Bowtie -->
          <path d="M48 92l12 6-12 6V92zm24 0l-12 6 12 6V92z" fill="#EF4444" stroke="#7F1D1D" stroke-width="1.6" stroke-linejoin="round"/>
          <circle cx="60" cy="98" r="3.5" fill="#FCA5A5"/>
        </svg>
      `;

    case "durovs_cap":
      return `
        <svg class="nft-model-svg" viewBox="0 0 120 120" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="${g1}" x1="25" y1="28" x2="95" y2="88" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#3B4252"/>
              <stop offset="60%" stop-color="#1E232D"/>
              <stop offset="100%" stop-color="#0F131A"/>
            </linearGradient>
            <linearGradient id="${g2}" x1="48" y1="36" x2="72" y2="62" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#FEF08A"/>
              <stop offset="100%" stop-color="#CA8A04"/>
            </linearGradient>
          </defs>
          <!-- Cap Crown -->
          <path d="M22 52c0-17 17-27 38-27s38 10 38 27l-5 19H27l-5-19z" fill="url(#${g1})" stroke="#64748B" stroke-width="1.8"/>
          <!-- Gold Band -->
          <path d="M27 65h66v8H27z" fill="url(#${g2})"/>
          <!-- Glossy Visor -->
          <path d="M24 73c18 11 54 11 72 0 4 6 2 17-36 19-38-2-40-13-36-19z" fill="#0B0F17" stroke="#475569" stroke-width="1.8"/>
          <path d="M34 78c15 7 37 7 52 0" stroke="#94A3B8" stroke-width="1.6" stroke-opacity="0.45" stroke-linecap="round"/>
          <!-- Gold Star Emblem -->
          <circle cx="60" cy="49" r="12" fill="url(#${g2})" stroke="#78350F" stroke-width="1.6"/>
          <path d="M60 40l2.4 5.2 5.6.7-4.1 3.9 1 5.6L60 52.6l-4.9 2.8 1-5.6-4.1-3.9 5.6-.7L60 40z" fill="#FFFBEB"/>
        </svg>
      `;

    case "vintage_cigar":
      return `
        <svg class="nft-model-svg" viewBox="0 0 120 120" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="${g1}" x1="20" y1="80" x2="96" y2="30" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#78350F"/>
              <stop offset="50%" stop-color="#B45309"/>
              <stop offset="100%" stop-color="#451A03"/>
            </linearGradient>
            <linearGradient id="${g2}" x1="45" y1="45" x2="65" y2="65" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#FEF08A"/>
              <stop offset="100%" stop-color="#D97706"/>
            </linearGradient>
          </defs>
          <!-- Smoke Wisps -->
          <path d="M88 28c4-6-4-11 2-17M96 34c5-5 0-12 5-17" stroke="#F8FAFC" stroke-opacity="0.55" stroke-width="2.5" stroke-linecap="round"/>
          <!-- Cigar Body -->
          <g transform="rotate(-28 60 60)">
            <rect x="18" y="48" width="76" height="24" rx="11" fill="url(#${g1})" stroke="#451A03" stroke-width="2"/>
            <!-- Gold Havana Band -->
            <rect x="44" y="47" width="17" height="26" rx="2" fill="url(#${g2})" stroke="#78350F" stroke-width="1.4"/>
            <circle cx="52.5" cy="60" r="5" fill="#991B1B" stroke="#FEF08A" stroke-width="1.2"/>
            <!-- Glowing Ember Tip -->
            <path d="M88 48h6c5 0 8 5 8 12s-3 12-8 12h-6V48z" fill="#334155"/>
            <path d="M93 51c3 2 4 6 4 9s-1 7-4 9" stroke="#FB923C" stroke-width="3" stroke-linecap="round"/>
          </g>
        </svg>
      `;

    case "astral_shard":
      return `
        <svg class="nft-model-svg" viewBox="0 0 120 120" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="${g1}" x1="30" y1="16" x2="90" y2="104" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#E879F9"/>
              <stop offset="50%" stop-color="#8B5CF6"/>
              <stop offset="100%" stop-color="#312E81"/>
            </linearGradient>
            <linearGradient id="${g2}" x1="40" y1="22" x2="80" y2="90" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.72"/>
              <stop offset="100%" stop-color="#38BDF8" stop-opacity="0.1"/>
            </linearGradient>
          </defs>
          <polygon points="60,14 90,48 76,102 44,102 30,48" fill="url(#${g1})" stroke="#F5D0FE" stroke-width="1.8" stroke-linejoin="round"/>
          <polygon points="60,14 90,48 60,64" fill="url(#${g2})"/>
          <polygon points="60,14 30,48 60,64" fill="#FFFFFF" fill-opacity="0.24"/>
          <polygon points="60,64 76,102 44,102" fill="#1E1B4B" fill-opacity="0.35"/>
          <circle cx="88" cy="24" r="3" fill="#F5D0FE"/>
          <circle cx="28" cy="82" r="2.2" fill="#BAE6FD"/>
        </svg>
      `;

    case "heart_locket":
      return `
        <svg class="nft-model-svg" viewBox="0 0 120 120" fill="none" aria-hidden="true">
          <defs>
            <radialGradient id="${g1}" cx="38%" cy="32%" r="68%">
              <stop offset="0%" stop-color="#FDA4AF"/>
              <stop offset="50%" stop-color="#E11D48"/>
              <stop offset="100%" stop-color="#881337"/>
            </radialGradient>
            <linearGradient id="${g2}" x1="40" y1="16" x2="80" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#FEF08A"/>
              <stop offset="100%" stop-color="#D97706"/>
            </linearGradient>
          </defs>
          <circle cx="60" cy="23" r="7" stroke="url(#${g2})" stroke-width="3.5"/>
          <path d="M60 95C33 78 21 61 21 44c0-11 8.5-19 19-19 8.5 0 15.5 5 20 11.5C64.5 30 71.5 25 80 25c10.5 0 19 8 19 19 0 17-12 34-39 51z" fill="url(#${g1})" stroke="url(#${g2})" stroke-width="3"/>
          <path d="M40 36c-6 1-10 6-9 12" stroke="#FFE4E6" stroke-width="3" stroke-linecap="round" stroke-opacity="0.7"/>
          <circle cx="60" cy="58" r="7" fill="url(#${g2})" stroke="#881337" stroke-width="1.5"/>
        </svg>
      `;

    case "username":
      return `
        <svg class="nft-model-svg" viewBox="0 0 120 120" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="${g1}" x1="22" y1="22" x2="98" y2="98" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#FFFDF8"/>
              <stop offset="100%" stop-color="#E2B65E"/>
            </linearGradient>
          </defs>
          <circle cx="60" cy="60" r="38" fill="rgba(255,255,255,0.12)" stroke="url(#${g1})" stroke-width="2.4"/>
          <text x="60" y="75" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-weight="700" font-size="52" fill="url(#${g1})">@</text>
        </svg>
      `;

    case "number":
      return `
        <svg class="nft-model-svg" viewBox="0 0 120 120" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="${g1}" x1="25" y1="20" x2="95" y2="100" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#FEF08A"/>
              <stop offset="100%" stop-color="#D97706"/>
            </linearGradient>
          </defs>
          <rect x="28" y="20" width="64" height="80" rx="12" fill="rgba(15,23,42,0.72)" stroke="url(#${g1})" stroke-width="2.4"/>
          <rect x="40" y="34" width="40" height="28" rx="6" fill="url(#${g1})" fill-opacity="0.9"/>
          <text x="60" y="83" text-anchor="middle" font-family="JetBrains Mono, monospace" font-weight="700" font-size="16" fill="#FEF08A">+888</text>
        </svg>
      `;

    case "ion_gem":
    default: {
      const label = escapeAttr((title || "").slice(0, 12));
      return `
        <svg class="nft-model-svg" viewBox="0 0 120 120" fill="none" aria-label="${label}">
          <defs>
            <linearGradient id="${g1}" x1="24" y1="16" x2="96" y2="104" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#A5F3FC"/>
              <stop offset="50%" stop-color="#38BDF8"/>
              <stop offset="100%" stop-color="#1D4ED8"/>
            </linearGradient>
          </defs>
          <ellipse cx="60" cy="60" rx="44" ry="18" transform="rotate(-24 60 60)" stroke="#BAE6FD" stroke-opacity="0.55" stroke-width="2"/>
          <ellipse cx="60" cy="60" rx="44" ry="18" transform="rotate(24 60 60)" stroke="#BAE6FD" stroke-opacity="0.55" stroke-width="2"/>
          <polygon points="60,20 88,60 60,100 32,60" fill="url(#${g1})" stroke="#E0F2FE" stroke-width="2" stroke-linejoin="round"/>
          <polygon points="60,20 88,60 60,60" fill="#FFFFFF" fill-opacity="0.34"/>
          <polygon points="60,60 88,60 60,100" fill="#1E3A8A" fill-opacity="0.28"/>
        </svg>
      `;
    }
  }
}

/**
 * Render full original Collectible NFT Showcase card top with:
 * 1) Radial Backdrop
 * 2) Pattern (Naqsh) overlay
 * 3) Floating Animated Vector Model
 */
export function renderNftShowcase(nft = {}, { compact = false } = {}) {
  const backdrop = String(nft.backdrop || "midnight_sapphire");
  const pattern = String(nft.pattern || "stars");
  const model = String(nft.model || "ion_gem");
  const edition = nft.edition ? `<span class="nft-edition-tag tabular">${escapeAttr(nft.edition)}</span>` : "";

  return `
    <div class="nft-showcase nft-backdrop-${escapeAttr(backdrop)} ${compact ? "is-compact" : ""}">
      ${renderPatternSvg(pattern)}
      <div class="nft-showcase-glow" aria-hidden="true"></div>
      ${edition}
      <div class="nft-model-wrap">
        ${renderNftModelSvg(model, nft.title || nft.nft_title || "")}
      </div>
    </div>
  `;
}

const UI_ICON_PATHS = {
  shop: '<path d="M4 9l1.5-5h13L20 9M5 9v10a1 1 0 001 1h12a1 1 0 001-1V9M9 14h6"/>',
  nft: '<path d="M12 3l8 6-8 12L4 9l8-6z"/><path d="M4 9h16"/>',
  orders: '<path d="M6 4h12v16l-3-2-3 2-3-2-3 2V4z"/><path d="M9 9h6M9 13h4"/>',
  api: '<path d="M8 9l-4 3 4 3M16 9l4 3-4 3M13 6l-2 12"/>',
  plug: '<path d="M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 01-4 4h-4a4 4 0 01-4-4V8h12z"/>',
  cabinet: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0114 0"/>',
  admin: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M16 12.5h5M3 10h18"/>',
  card: '<rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M2.5 10h19M6.5 14.5h4"/>',
  star: '<path d="M12 3l2.6 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.3 2.9 1.1-6.1-4.5-4.2 6.1-.8L12 3z"/>',
  diamond: '<path d="M6 4h12l4 5-10 11L2 9l4-5z"/><path d="M2 9h20"/>',
  gift: '<rect x="4" y="10" width="16" height="10" rx="1.5"/><path d="M2 7h20v3H2zM12 7v13M12 7c-2-3.5-5.5-3-5.5-.5S9 7 12 7zm0 0c2-3.5 5.5-3 5.5-.5S15 7 12 7z"/>',
  smm: '<path d="M4 17l5-5 4 4 7-8"/><path d="M15 8h5v5"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.8 12.2L20 3M17 6l2.5 2.5M14.5 8.5L17 11"/>',
  sync: '<path d="M20 12a8 8 0 00-14-5.3M4 4v5h5M4 12a8 8 0 0014 5.3M20 20v-5h-5"/>',
  play: '<polygon points="6,4 20,12 6,20"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.8 2.8 0 015.2 1c0 1.8-2.7 2.2-2.7 4M12 17.5h.01"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M3 19a6 6 0 0112 0"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14a5 5 0 014 5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-1.8-.3 1.6 1.6 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.6 1.6 0 00-1-1.5 1.6 1.6 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.6 1.6 0 00.3-1.8 1.6 1.6 0 00-1.5-1H3a2 2 0 110-4h.1a1.6 1.6 0 001.5-1 1.6 1.6 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.6 1.6 0 001.8.3h.1a1.6 1.6 0 001-1.5V3a2 2 0 114 0v.1a1.6 1.6 0 001 1.5 1.6 1.6 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.6 1.6 0 00-.3 1.8v.1a1.6 1.6 0 001.5 1H21a2 2 0 110 4h-.1a1.6 1.6 0 00-1.5 1z"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  palette: '<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2a10 10 0 00-1 19.95 1.5 1.5 0 001.5-1.5v-.5a1.5 1.5 0 011.5-1.5h1.8A4.2 4.2 0 0020 14.2C20 7.5 16.4 2 12 2z"/>',
  layers: '<polygon points="12,3 21,8 12,13 3,8"/><path d="M3 13l9 5 9-5M3 18l9 5 9-5"/>',
  at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 006 0v-1a10 10 0 10-4 8"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5V8z"/><path d="M3 8l9 5 9-5M12 13v9"/>',
};

export function renderUiIcon(name = "star", extraClass = "") {
  const path = UI_ICON_PATHS[name] || UI_ICON_PATHS.star;
  const cls = `ui-ico ${extraClass}`.trim();
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

