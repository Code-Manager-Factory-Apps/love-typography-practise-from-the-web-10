const GOOGLE_METADATA_URL = 'https://fonts.google.com/metadata/fonts';
const GF_RAW_OFL = 'https://raw.githubusercontent.com/google/fonts/main/ofl';
const GF_CSS2 = 'https://fonts.googleapis.com/css2';
const OFL_LICENSE_URL = 'https://openfontlicense.org';

const TARGET_LATIN = 82;
const TARGET_ARABIC = 20;
const MAX_FONT_BYTES = 650 * 1024;
const MIN_FONT_BYTES = 4096;
const CONCURRENCY = 6;

const decoder = new TextDecoder('utf-8');
const encoder = new TextEncoder();

// Priority Arabic OFL families with defensible calligraphic/typographic styles
const ARABIC_PRIORITY = [
  { family: 'Amiri', style: 'نسخ', note: 'Classical Naskh proportions with crisp reed-pen stroke modulation and generous ascenders.' },
  { family: 'Scheherazade New', style: 'نسخ', note: 'Traditional Naskh book hand engineered for clear vocalization marks and open counters.' },
  { family: 'Lateef', style: 'نسخ', note: 'Simplified Naskh proportions with tall vertical stems and clean medial connections.' },
  { family: 'Harmattan', style: 'نسخ', note: 'West African Naskh-inspired forms with sturdy stroke weight and open bowls.' },
  { family: 'Markazi Text', style: 'نسخ', note: 'Contemporary editorial Naskh balancing classic calligraphic terminals with tight line height.' },
  { family: 'Alkalami', style: 'نسخ', note: 'Kano-style wooden-qalam Naskh featuring bold angular terminals and rhythmic baseline.' },
  { family: 'Reem Kufi', style: 'كوفي', note: 'Modern Kufic geometry pairing flat horizontal baselines with crisp diagonal cuts.' },
  { family: 'Kufam', style: 'كوفي', note: 'Geometric Kufic structure with squared bowls and disciplined horizontal rhythm.' },
  { family: 'Noto Kufi Arabic', style: 'كوفي', note: 'Modular Kufic sans with uniform stroke thickness and wide rectangular counters.' },
  { family: 'Aref Ruqaa', style: 'رقعة', note: 'Expressive Ruqaa hybrid with compact loops, sloped strokes, and lively ligatures.' },
  { family: 'Cairo', style: 'sans', note: 'Balanced modern Arabic sans matching Naskh-derived proportions to a clean geometric skeleton.' },
  { family: 'Tajawal', style: 'sans', note: 'Low-contrast Arabic sans with open apertures and calm horizontal reading rhythm.' },
  { family: 'Almarai', style: 'sans', note: 'Compact UI sans with sturdy stems and clear dot separation at small sizes.' },
  { family: 'Alexandria', style: 'sans', note: 'Clean geometric-humanist Arabic sans with crisp baseline alignment.' },
  { family: 'Changa', style: 'sans', note: 'Square-proportioned Arabic sans with slightly condensed counters for tight headlines.' },
  { family: 'El Messiri', style: 'display', note: 'High-contrast modern display face inspired by classical calligraphic brush flare.' },
  { family: 'Mada', style: 'sans', note: 'Minimalist low-contrast Arabic sans with generous x-height and open bowls.' },
  { family: 'Readex Pro', style: 'sans', note: 'High-legibility Arabic sans tuned for extended reading and clean diacritic clearance.' },
  { family: 'IBM Plex Sans Arabic', style: 'sans', note: 'Technical grotesk-inspired Arabic with crisp 90-degree terminals and even texture.' },
  { family: 'Lalezar', style: 'display', note: 'Bold, energetic display face with heavy vertical stems and playful angled terminals.' },
  { family: 'Rakkas', style: 'display', note: 'Single-weight display face echoing bold Egyptian poster lettering.' },
  { family: 'Vazirmatn', style: 'sans', note: 'Clean contemporary Naskh-sans hybrid with balanced stroke contrast.' },
  { family: 'Beiruti', style: 'sans', note: 'Contemporary editorial Arabic sans with subtle calligraphic warmth.' },
  { family: 'Fustat', style: 'sans', note: 'Modern Arabic sans with crisp geometric joints and open counters.' },
];

// Priority Latin OFL families covering serif, sans, display, and script
const LATIN_PRIORITY = [
  'Inter', 'Source Sans 3', 'Space Grotesk', 'Work Sans', 'DM Sans', 'Plus Jakarta Sans',
  'IBM Plex Sans', 'IBM Plex Mono', 'IBM Plex Serif', 'Playfair Display', 'Libre Baskerville',
  'DM Serif Display', 'Lora', 'EB Garamond', 'Cormorant Garamond', 'Merriweather', 'PT Serif',
  'Crimson Pro', 'Spectral', 'Fraunces', 'Bitter', 'Newsreader', 'Vollkorn', 'Cardo',
  'Alegreya', 'Alegreya Sans', 'Fira Sans', 'Fira Code', 'JetBrains Mono', 'Space Mono',
  'Inconsolata', 'Roboto Mono', 'Archivo', 'Archivo Black', 'Barlow', 'Barlow Condensed',
  'Oswald', 'Montserrat', 'Raleway', 'Poppins', 'Nunito', 'Quicksand', 'Rubik', 'Karla',
  'Manrope', 'Outfit', 'Syne', 'Epilogue', 'Sora', 'Urbanist', 'Lexend', 'Figtree',
  'Bricolage Grotesque', 'Instrument Serif', 'Instrument Sans', 'Bodoni Moda', 'Cinzel',
  'Abril Fatface', 'Bebas Neue', 'Anton', 'Righteous', 'Alfa Slab One', 'Arvo', 'Zilla Slab',
  'Josefin Sans', 'Josefin Slab', 'Cabin', 'Hind', 'Lato', 'Mulish', 'Heebo', 'Titillium Web',
  'Exo 2', 'Orbitron', 'Pacifico', 'Dancing Script', 'Caveat', 'Great Vibes', 'Sacramento',
  'Satisfy', 'Lobster', 'Kaushan Script', 'Yellowtail', 'Courgette', 'Permanent Marker',
  'Shadows Into Light', 'Amatic SC', 'Special Elite', 'Courier Prime', 'Libre Franklin',
  'Public Sans', 'Red Hat Display', 'Red Hat Text', 'Schibsted Grotesk', 'Onest',
];

const LATIN_PHRASES = [
  'Sphinx of black quartz, judge my vow',
  'Pack my box with five dozen liquor jugs',
  'Quick zephyrs blow, vexing daft Jim',
  'Bright vixens jump; dozy fowl quit',
  'Hand-set type breathes in quiet margins',
  'Contrast and rhythm shape every glyph',
  'Optical balance guides the eye across lines',
  'Crisp terminals anchor the baseline',
  'Aperture and counter hold the page light',
  'Proportion links capital height to x-height',
];

const ARABIC_PHRASES = [
  'الخط العربي هندسة روحانية بآلة جسمانية',
  'جمال الحرف في توازن القلم والسطر',
  'نسيج الحروف يجمع بين الرصانة والإيقاع',
  'وضوح النقطة والفتحة أساس القراءة السليمة',
  'تناسق الصواعد والروابط يصنع إيقاع الصفحة',
  'بين الكوفي الهندسي والنسخ الموزون حوار بصري',
];

// Curated external web references across 5 link categories and 10+ distinct domains
const CURATED_REFERENCES = [
  // Fonts In Use (inuse)
  {
    id: 'inuse-chicago-seed-82406',
    title: 'Chicago Seed, Vol. 3, No. 11',
    source_url: 'https://fontsinuse.com/uses/82406/chicago-seed-vol-3-no-11',
    kind: 'inuse',
    expectText: 'Chicago Seed',
    sourceCredit: 'Fonts In Use — Chicago Seed, Vol. 3, No. 11 (1967–1974)',
    substituteFamily: 'Inter',
    script: 'Latin',
    style: 'sans',
    phrase: 'Chicago Seed Vol. 3',
    engine: 'ltr',
    tilt: 0,
    align: 'left',
    preset: 'headline',
    reason: 'Specimen preview in OFL Inter echoing the grotesk news-headline structure documented on Fonts In Use. Practice text (invented for this drill): focus on tight headline tracking and flat-sided bowl rhythm.',
  },
  {
    id: 'inuse-chelsea-florist-82100',
    title: 'Chelsea Florist sign',
    source_url: 'https://fontsinuse.com/uses/82100/chelsea-florist-sign',
    kind: 'inuse',
    expectText: 'Chelsea Florist',
    sourceCredit: 'Fonts In Use — Chelsea Florist sign (NYC, 1977)',
    substituteFamily: 'Pacifico',
    script: 'Latin',
    style: 'script',
    phrase: 'Chelsea Florist',
    engine: 'diagonal',
    tilt: -3,
    align: 'center',
    preset: 'headline',
    reason: 'Specimen preview in OFL Pacifico modelling the connected brush script awning lettering (Coronet/Charme) on Fonts In Use. Practice text (curated for this drill): study entry strokes and sloped baseline flow.',
  },
  {
    id: 'inuse-cats-cradle-82254',
    title: "Cat's Cradle by Kurt Vonnegut, Jr. (Delta)",
    source_url: 'https://fontsinuse.com/uses/82254/cat-s-cradle-by-kurt-vonnegut-jr-delta',
    kind: 'inuse',
    expectText: 'Vonnegut',
    sourceCredit: "Fonts In Use — Cat's Cradle, Delta paperback (1963)",
    substituteFamily: 'Fraunces',
    script: 'Latin',
    style: 'display',
    phrase: "Cat's Cradle",
    engine: 'ltr',
    tilt: 0,
    align: 'center',
    preset: 'headline',
    reason: 'Specimen preview in OFL Fraunces reflecting the soft-serif display presence of the 1963 Delta cover on Fonts In Use. Practice text (curated for this drill): inspect curved terminals and bulbous serifs.',
  },
  {
    id: 'inuse-roderick-random-82476',
    title: 'Roderick Random by Tobias Smollett (Signet)',
    source_url: 'https://fontsinuse.com/uses/82476/roderick-random-by-tobias-smollett-signet',
    kind: 'inuse',
    expectText: 'Roderick Random',
    sourceCredit: 'Fonts In Use — Roderick Random, Signet edition',
    substituteFamily: 'Archivo',
    script: 'Latin',
    style: 'sans',
    phrase: 'Signet Classic Edition',
    engine: 'ltr',
    tilt: 0,
    align: 'left',
    preset: 'stack',
    reason: 'Specimen preview in OFL Archivo approximating the American gothic (News Gothic) hierarchy on Fonts In Use. Practice text (invented for this drill): compare condensed proportions and clean aperture spacing.',
  },
  {
    id: 'inuse-fortnum-mason-82381',
    title: 'Fortnum & Mason cracker advertising flyers',
    source_url: 'https://fontsinuse.com/uses/82381/fortnum-and-mason-cracker-advertising-flyers',
    kind: 'inuse',
    expectText: 'Fortnum',
    sourceCredit: 'Fonts In Use — Fortnum & Mason advertising flyers',
    substituteFamily: 'EB Garamond',
    script: 'Latin',
    style: 'serif',
    phrase: 'Christmas Crackers & Fare',
    engine: 'ltr',
    tilt: 0,
    align: 'center',
    preset: 'stack',
    reason: 'Specimen preview in OFL EB Garamond matching the Monotype Garamond and Caslon editorial setting on Fonts In Use. Practice text (invented for this drill): observe old-style diagonal stress and bracketed serifs.',
  },
  // Independent Foundries (foundry)
  {
    id: 'foundry-klim-soehne',
    title: 'Söhne — Klim Type Foundry',
    source_url: 'https://klim.co.nz/fonts/soehne/',
    kind: 'foundry',
    expectText: 'Klim',
    sourceCredit: 'Klim Type Foundry — Söhne by Kris Sowersby',
    substituteFamily: 'Inter',
    script: 'Latin',
    style: 'sans',
    phrase: 'Neo-grotesk clarity in print',
    engine: 'ltr',
    tilt: 0,
    align: 'left',
    preset: 'stack',
    reason: 'Specimen preview in OFL Inter referencing Klim Type Foundry’s Söhne neo-grotesk proportions. Practice text (invented for this drill): examine horizontal terminals and even stroke modulation.',
  },
  {
    id: 'foundry-klim-tiempos',
    title: 'Tiempos Text — Klim Type Foundry',
    source_url: 'https://klim.co.nz/fonts/tiempos-text/',
    kind: 'foundry',
    expectText: 'Tiempos',
    sourceCredit: 'Klim Type Foundry — Tiempos Text by Kris Sowersby',
    substituteFamily: 'Newsreader',
    script: 'Latin',
    style: 'serif',
    phrase: 'Economic editorial text serif',
    engine: 'ltr',
    tilt: 0,
    align: 'left',
    preset: 'stack',
    reason: 'Specimen preview in OFL Newsreader echoing Tiempos Text’s compact x-height and crisp wedge serifs. Practice text (invented for this drill): test editorial line measure and counter openness.',
  },
  {
    id: 'foundry-commercial-graphik',
    title: 'Graphik — Commercial Type',
    source_url: 'https://commercialtype.com/catalog/graphik',
    kind: 'foundry',
    expectText: 'Graphik',
    sourceCredit: 'Commercial Type — Graphik by Christian Schwartz',
    substituteFamily: 'DM Sans',
    script: 'Latin',
    style: 'sans',
    phrase: 'Swiss poster geometry reduced',
    engine: 'ltr',
    tilt: 0,
    align: 'left',
    preset: 'caption',
    reason: 'Specimen preview in OFL DM Sans referencing Graphik’s mid-century Swiss sans geometry. Practice text (invented for this drill): check circular O bowls against narrow E and S widths.',
  },
  {
    id: 'foundry-grilli-gt-america',
    title: 'GT America — Grilli Type',
    source_url: 'https://www.grillitype.com/font/gt-america',
    kind: 'foundry',
    expectText: 'GT America',
    sourceCredit: 'Grilli Type — GT America by Noël Leu & Seb McLauchlan',
    substituteFamily: 'Work Sans',
    script: 'Latin',
    style: 'sans',
    phrase: 'American Gothic meets Swiss',
    engine: 'ltr',
    tilt: 0,
    align: 'left',
    preset: 'headline',
    reason: 'Specimen preview in OFL Work Sans bridging 19th-century gothic warmth and neo-grotesk discipline. Practice text (invented for this drill): inspectink-trap-inspired joins and cap-to-x-height ratio.',
  },
  {
    id: 'foundry-29lt-bukra',
    title: '29LT Bukra — 29Letters',
    source_url: 'https://www.29lt.com/product/29lt-bukra/',
    kind: 'foundry',
    expectText: 'Bukra',
    sourceCredit: '29LT — 29LT Bukra by Pascal Zoghbi',
    substituteFamily: 'Cairo',
    script: 'Arabic',
    style: 'sans',
    phrase: 'حروف عربية هندسية معاصرة',
    engine: 'rtl',
    tilt: 0,
    align: 'right',
    preset: 'headline',
    reason: 'Specimen preview in OFL Cairo referencing 29LT Bukra’s geometric Kufic-sans synthesis. Practice text (invented for this drill): check flat baseline alignment and crisp angular terminals.',
  },
  {
    id: 'foundry-29lt-zarid',
    title: '29LT Zarid Display — 29Letters',
    source_url: 'https://www.29lt.com/product/29lt-zarid-display/',
    kind: 'foundry',
    expectText: 'Zarid',
    sourceCredit: '29LT — 29LT Zarid Display by Pascal Zoghbi',
    substituteFamily: 'El Messiri',
    script: 'Arabic',
    style: 'display',
    phrase: 'تباين حاد في نهايات الحروف',
    engine: 'rtl',
    tilt: 0,
    align: 'right',
    preset: 'headline',
    reason: 'Specimen preview in OFL El Messiri echoing 29LT Zarid Display’s flared calligraphic contrast. Practice text (invented for this drill): study thick-thin transitions and terminal sharpness.',
  },
  // Type Blogs & Criticism (blog)
  {
    id: 'blog-typographica-elfreth',
    title: 'Elfreth Review — Typographica',
    source_url: 'https://typographica.org/typeface-reviews/elfreth/',
    kind: 'blog',
    expectText: 'Elfreth',
    sourceCredit: 'Typographica — Elfreth reviewed by Grant Hutchinson',
    substituteFamily: 'Libre Baskerville',
    script: 'Latin',
    style: 'serif',
    phrase: 'Philadelphia Colonial Revival',
    engine: 'ltr',
    tilt: 0,
    align: 'left',
    preset: 'stack',
    reason: 'Specimen preview in OFL Libre Baskerville reflecting the transitional revival proportions discussed on Typographica. Practice text (invented for this drill): examine vertical stress and crisp ball terminals.',
  },
  {
    id: 'blog-typographica-tomasa',
    title: 'Tomasa Review — Typographica',
    source_url: 'https://typographica.org/typeface-reviews/tomasa/',
    kind: 'blog',
    expectText: 'Tomasa',
    sourceCredit: 'Typographica — Tomasa reviewed by Álvaro Franca',
    substituteFamily: 'Cormorant Garamond',
    script: 'Latin',
    style: 'serif',
    phrase: 'Sharp calligraphic wedge serifs',
    engine: 'ltr',
    tilt: 0,
    align: 'left',
    preset: 'headline',
    reason: 'Specimen preview in OFL Cormorant Garamond echoing the high-contrast expressive serif critique on Typographica. Practice text (invented for this drill): compare hairline crossbars against heavy stems.',
  },
  {
    id: 'blog-alphabettes-didactica',
    title: 'La familia Didactica — Alphabettes',
    source_url: 'https://www.alphabettes.org/la-familia-didactica/',
    kind: 'blog',
    expectText: 'Didactica',
    sourceCredit: 'Alphabettes — La familia Didactica',
    substituteFamily: 'Quicksand',
    script: 'Latin',
    style: 'sans',
    phrase: 'Open counters for early readers',
    engine: 'ltr',
    tilt: 0,
    align: 'left',
    preset: 'caption',
    reason: 'Specimen preview in OFL Quicksand modelling the friendly single-storey didactic letterforms explored on Alphabettes. Practice text (invented for this drill): inspect rounded terminals and open a/g forms.',
  },
  {
    id: 'blog-typewolf-futura',
    title: 'Futura Field Guide — Typewolf',
    source_url: 'https://www.typewolf.com/futura',
    kind: 'blog',
    expectText: 'Futura',
    sourceCredit: 'Typewolf — Futura notes (Paul Renner, 1927)',
    substituteFamily: 'Plus Jakarta Sans',
    script: 'Latin',
    style: 'sans',
    phrase: 'Geometric circles and triangles',
    engine: 'ltr',
    tilt: 0,
    align: 'center',
    preset: 'headline',
    reason: 'Specimen preview in OFL Plus Jakarta Sans referencing Paul Renner’s geometric sans principles on Typewolf. Practice text (invented for this drill): measure pointed apexes and circular counters.',
  },
  // Lettering & Signage Archives (signage)
  {
    id: 'signage-ghostsigns-bile-beans',
    title: 'Bile Beans Ghost Sign, Cricklewood',
    source_url: 'https://ghostsigns.co.uk/2026/11/a-bile-beans-ghost-sign-revealed-in-cricklewood-london/',
    kind: 'signage',
    expectText: 'Bile Beans',
    sourceCredit: 'Ghostsigns — Cricklewood painted wall sign archive',
    substituteFamily: 'Alfa Slab One',
    script: 'Latin',
    style: 'display',
    phrase: 'Cricklewood Wall Lettering',
    engine: 'diagonal',
    tilt: -2,
    align: 'center',
    preset: 'headline',
    reason: 'Specimen preview in OFL Alfa Slab One evoking bold Victorian/Edwardian painted wall-sign slab serifs documented by Ghostsigns. Practice text (invented for this drill): check heavy bracketed slabs and slight architectural tilt.',
  },
  {
    id: 'signage-ghostsigns-boyd',
    title: 'Boyd Pianos Ghost Sign, London E8',
    source_url: 'https://ghostsigns.co.uk/2025/05/the-boyd-is-back-in-town/',
    kind: 'signage',
    expectText: 'Boyd',
    sourceCredit: 'Ghostsigns — Boyd Pianos, Shacklewell Lane E8',
    substituteFamily: 'Bebas Neue',
    script: 'Latin',
    style: 'display',
    phrase: 'BOYD PIANOS LONDON',
    engine: 'ltr',
    tilt: 0,
    align: 'center',
    preset: 'headline',
    reason: 'Specimen preview in OFL Bebas Neue modelling condensed all-caps signwriter block lettering from the Ghostsigns archive. Practice text (invented for this drill): study narrow vertical rhythm and tight word spacing.',
  },
  {
    id: 'signage-letterform-super-veloz',
    title: 'Inside Super-Veloz — Letterform Archive',
    source_url: 'https://letterformarchive.org/news/inside-super-veloz/',
    kind: 'signage',
    expectText: 'Super-Veloz',
    sourceCredit: 'Letterform Archive — Joan Trochut’s Super-Veloz (1930–1955)',
    substituteFamily: 'Space Grotesk',
    script: 'Latin',
    style: 'display',
    phrase: 'Modular Metal Type Blocks',
    engine: 'ltr',
    tilt: 0,
    align: 'left',
    preset: 'headline',
    reason: 'Specimen preview in OFL Space Grotesk echoing Joan Trochut’s modular geometric construction archived at Letterform Archive. Practice text (invented for this drill): observe repeating modular curves and square joints.',
  },
  // Arabic Calligraphy Archives (calligraphy)
  {
    id: 'calligraphy-sakkal-kufic',
    title: 'The Kufic Styles — Mamoun Sakkal',
    source_url: 'https://www.sakkal.com/ArtArabicCalligraphy3.html',
    kind: 'calligraphy',
    expectText: 'Kufic',
    sourceCredit: 'Sakkal Design — The Kufic Styles by Mamoun Sakkal (1993)',
    substituteFamily: 'Reem Kufi',
    script: 'Arabic',
    style: 'كوفي',
    phrase: 'الكوفي المربع والهندسة المعمارية',
    engine: 'rtl',
    tilt: 0,
    align: 'right',
    preset: 'headline',
    reason: 'Specimen preview in OFL Reem Kufi illustrating the angular Kufic tradition documented by Mamoun Sakkal. Practice text (invented for this drill): focus on horizontal baseline extension and crisp 90-degree corners.',
  },
  {
    id: 'calligraphy-sakkal-cursive',
    title: 'The Cursive Styles — Mamoun Sakkal',
    source_url: 'https://www.sakkal.com/ArtArabicCalligraphy4.html',
    kind: 'calligraphy',
    expectText: 'Cursive',
    sourceCredit: 'Sakkal Design — The Cursive Styles by Mamoun Sakkal',
    substituteFamily: 'Amiri',
    script: 'Arabic',
    style: 'نسخ',
    phrase: 'النسخ والثلث وتوازن القلم المشطوف',
    engine: 'rtl',
    tilt: 0,
    align: 'right',
    preset: 'stack',
    reason: 'Specimen preview in OFL Amiri representing the proportioned cursive Naskh tradition analyzed by Mamoun Sakkal. Practice text (invented for this drill): observe reed-pen nib angle and descending bowl curves.',
  },
  {
    id: 'calligraphy-sakkal-modern',
    title: 'Arabic Calligraphy Today — Mamoun Sakkal',
    source_url: 'https://www.sakkal.com/ArtArabicCalligraphy5.html',
    kind: 'calligraphy',
    expectText: 'Arabic',
    sourceCredit: 'Sakkal Design — Contemporary Arabic Calligraphy by Mamoun Sakkal',
    substituteFamily: 'Aref Ruqaa',
    script: 'Arabic',
    style: 'رقعة',
    phrase: 'الرقعة اليومية وسرعة الاتصال',
    engine: 'rtl',
    tilt: 0,
    align: 'right',
    preset: 'stack',
    reason: 'Specimen preview in OFL Aref Ruqaa demonstrating compact Ruqaa ligatures and sloped horizontal strokes. Practice text (invented for this drill): compare tight dot placement with classic Naskh.',
  },
  {
    id: 'calligraphy-arabiccalligraphy-archive',
    title: 'Arabic Calligraphy Gallery & Scripts',
    source_url: 'https://www.arabiccalligraphy.com/',
    kind: 'calligraphy',
    expectText: 'Calligraphy',
    sourceCredit: 'ArabicCalligraphy.com — Classical Script Archive',
    substituteFamily: 'Scheherazade New',
    script: 'Arabic',
    style: 'ثلث',
    phrase: 'خط الثلث وجمال التراكيب الكلاسيكية',
    engine: 'rtl',
    tilt: 0,
    align: 'right',
    preset: 'headline',
    reason: 'Specimen preview in OFL Scheherazade New modelling classical calligraphic proportions referenced on ArabicCalligraphy.com. Practice text (invented for this drill): study tall alif ascenders and vocalization balance.',
  },
];

function toIdSlug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function toRepoSlug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseMetadataPb(text) {
  const name = text.match(/^name:\s*"([^"]+)"/m)?.[1] || '';
  const designer = text.match(/^designer:\s*"([^"]+)"/m)?.[1] || '';
  const license = text.match(/^license:\s*"([^"]+)"/m)?.[1] || '';
  const category = text.match(/^category:\s*"([^"]+)"/m)?.[1] || '';
  const copyrights = [...text.matchAll(/copyright:\s*"([^"]+)"/g)].map((m) => m[1]);
  return { name, designer, license, category, copyrights: [...new Set(copyrights)] };
}

function pickLatinStyle(metaEntry, pbCategory) {
  const fam = metaEntry.family.toLowerCase();
  const cat = (metaEntry.category || pbCategory || '').toLowerCase();
  if (cat.includes('handwriting') || fam.includes('script') || fam.includes('vibes') || fam.includes('pacifico') || fam.includes('caveat') || fam.includes('sacramento') || fam.includes('satisfy') || fam.includes('lobster') || fam.includes('yellowtail') || fam.includes('courgette')) {
    return 'script';
  }
  if (cat.includes('display') || fam.includes('display') || fam.includes('bebas') || fam.includes('anton') || fam.includes('righteous') || fam.includes('alfa slab') || fam.includes('abril') || fam.includes('cinzel') || fam.includes('orbitron') || fam.includes('amatic') || fam.includes('marker')) {
    return 'display';
  }
  if (cat.includes('serif') && !cat.includes('sans')) {
    return 'serif';
  }
  return 'sans';
}

function pickArabicStyle(metaEntry, priorityMap) {
  const p = priorityMap.get(metaEntry.family);
  if (p) return p.style;
  const cat = (metaEntry.category || '').toLowerCase();
  if (cat.includes('display')) return 'display';
  if (cat.includes('serif')) return 'نسخ';
  return 'sans';
}

function hasSfntHeader(bytes) {
  if (bytes.byteLength < 12) return false;
  const b0 = bytes[0], b1 = bytes[1], b2 = bytes[2], b3 = bytes[3];
  const tag = String.fromCharCode(b0, b1, b2, b3);
  if (tag === 'OTTO' || tag === 'ttcf' || tag === 'true' || tag === 'wOF2') return true;
  return b0 === 0x00 && b1 === 0x01 && b2 === 0x00 && b3 === 0x00;
}

function hasArabicShapingTables(bytes) {
  // Check SFNT directory header (first 1024 bytes) for GSUB and GPOS tables
  const head = decoder.decode(bytes.slice(0, Math.min(bytes.byteLength, 1024)));
  return head.includes('GSUB') && head.includes('GPOS');
}

function extractFontUrl(cssText, script) {
  const blocks = cssText.split('@font-face');
  const candidates = [];
  for (const blk of blocks) {
    const urlMatch = blk.match(/url\((https:\/\/[^)]+\.(ttf|woff2))\)/i);
    if (!urlMatch) continue;
    candidates.push({
      url: urlMatch[1],
      ext: urlMatch[2].toLowerCase(),
      isArabic: /arabic/i.test(blk) || /U\+0600/i.test(blk),
      isLatin: /latin/i.test(blk) || /U\+0000/i.test(blk),
    });
  }
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];
  if (script === 'Arabic') {
    return candidates.find((c) => c.isArabic) || candidates[candidates.length - 1];
  }
  return candidates.find((c) => c.isLatin) || candidates[candidates.length - 1];
}

function isDuplicateVariant(family, seenBaseNames) {
  const base = family
    .replace(/\b(Ink|Hollow|Play|SC|Condensed|Semi Condensed|Extra Condensed|Quran)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (seenBaseNames.has(base)) return true;
  seenBaseNames.add(base);
  return false;
}

async function mapPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current], current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

function buildLatinReason(family, style, designer, pbCategory) {
  const desc = {
    serif: 'modulated strokes, bracketed serifs, and balanced editorial proportions',
    sans: 'clean stroke terminals, open apertures, and steady x-height rhythm',
    display: 'high visual contrast and sculpted headline proportions',
    script: 'connected calligraphic flow, entry strokes, and rhythmic slant',
  }[style] || 'distinctive letterform geometry';
  const catLabel = pbCategory ? pbCategory.toLowerCase().replace('_', ' ') : style;
  return `OFL-1.1 ${catLabel} typeface by ${designer}; practice ${desc} in ${family}.`;
}

export async function collect(io) {
  if (!io || typeof io.get !== 'function' || typeof io.asset !== 'function') {
    throw new Error('collect(io) requires io.get(url) and io.asset(relativePath, bytes)');
  }

  // 1. Fetch official Google Fonts catalogue
  const metaRaw = decoder.decode(await io.get(GOOGLE_METADATA_URL));
  const metaJson = JSON.parse(metaRaw.startsWith(")]}'") ? metaRaw.slice(4) : metaRaw);
  const allFamilies = Array.isArray(metaJson.familyMetadataList) ? metaJson.familyMetadataList : [];

  const byName = new Map(allFamilies.map((f) => [f.family, f]));
  const arabicPriorityMap = new Map(ARABIC_PRIORITY.map((p) => [p.family, p]));

  const eligible = (f) =>
    f &&
    f.isOpenSource === true &&
    !f.isBrandFont &&
    f.fonts &&
    Boolean(f.fonts['400']) &&
    (typeof f.size !== 'number' || f.size <= 1200000);

  // Build ordered candidate pools with reserve candidates
  const arabicPool = [];
  const seenArabic = new Set();
  for (const p of ARABIC_PRIORITY) {
    const f = byName.get(p.family);
    if (eligible(f) && f.subsets?.includes('arabic') && !isDuplicateVariant(f.family, seenArabic)) {
      arabicPool.push(f);
    }
  }
  for (const f of allFamilies.filter((x) => eligible(x) && x.subsets?.includes('arabic') && !x.isNoto)) {
    if (!byName.has(f.family)) continue;
    if (arabicPool.some((a) => a.family === f.family)) continue;
    if (!isDuplicateVariant(f.family, seenArabic)) arabicPool.push(f);
  }

  const latinPool = [];
  const seenLatin = new Set();
  for (const name of LATIN_PRIORITY) {
    const f = byName.get(name);
    if (eligible(f) && f.subsets?.includes('latin') && !f.subsets?.includes('arabic') && !isDuplicateVariant(f.family, seenLatin)) {
      latinPool.push(f);
    }
  }
  const remainingLatin = allFamilies
    .filter((f) => eligible(f) && f.subsets?.includes('latin') && !f.subsets?.includes('arabic') && !f.isNoto)
    .sort((a, b) => (a.popularity ?? 9999) - (b.popularity ?? 9999));
  for (const f of remainingLatin) {
    if (latinPool.some((l) => l.family === f.family)) continue;
    if (!isDuplicateVariant(f.family, seenLatin)) latinPool.push(f);
  }

  const savedFonts = new Map(); // family -> { font: 'fonts/<slug>.<ext>', style, script }

  async function processGoogleFamily(metaEntry, script, index) {
    const family = metaEntry.family;
    const repoSlug = toRepoSlug(family);
    const idSlug = toIdSlug(family);
    if (!repoSlug || !idSlug) return null;

    try {
      const [pbBytes, oflBytes, cssBytes] = await Promise.all([
        io.get(`${GF_RAW_OFL}/${repoSlug}/METADATA.pb`),
        io.get(`${GF_RAW_OFL}/${repoSlug}/OFL.txt`),
        io.get(`${GF_CSS2}?family=${encodeURIComponent(family)}:wght@400&display=swap`),
      ]);

      const pbText = decoder.decode(pbBytes);
      const oflText = decoder.decode(oflBytes);
      const pb = parseMetadataPb(pbText);

      if (pb.license !== 'OFL') return null;
      if (!/SIL OPEN FONT LICENSE/i.test(oflText) || !/1\.1/.test(oflText)) return null;

      const designer = pb.designer || (Array.isArray(metaEntry.designers) ? metaEntry.designers.join(', ') : '');
      if (!designer) return null;

      const cssText = decoder.decode(cssBytes);
      const fontTarget = extractFontUrl(cssText, script);
      if (!fontTarget) return null;

      const fontBytes = await io.get(fontTarget.url);
      if (fontBytes.byteLength < MIN_FONT_BYTES || fontBytes.byteLength > MAX_FONT_BYTES) return null;
      if (!hasSfntHeader(fontBytes)) return null;
      if (script === 'Arabic' && fontTarget.ext === 'ttf' && !hasArabicShapingTables(fontBytes)) {
        return null;
      }

      const fontRelPath = `fonts/${idSlug}.${fontTarget.ext}`;
      const noticeRelPath = `fonts/${idSlug}.txt`;
      const noticeContent = [
        `Family: ${family}`,
        `Designer: ${designer}`,
        `License: OFL-1.1`,
        ...(pb.copyrights.length ? pb.copyrights : ['Copyright: See OFL notice below']),
        '',
        oflText.trim(),
        '',
      ].join('\n');

      await Promise.all([
        io.asset(fontRelPath, fontBytes),
        io.asset(noticeRelPath, encoder.encode(noticeContent)),
      ]);

      const style = script === 'Arabic'
        ? pickArabicStyle(metaEntry, arabicPriorityMap)
        : pickLatinStyle(metaEntry, pb.category);

      const priorityNote = arabicPriorityMap.get(family)?.note;
      const reason = script === 'Arabic'
        ? `OFL-1.1 Arabic typeface by ${designer}. ${priorityNote || 'Study calligraphic stroke modulation, baseline connections, and dot placement.'}`
        : buildLatinReason(family, style, designer, pb.category);

      const phrase = script === 'Arabic'
        ? ARABIC_PHRASES[index % ARABIC_PHRASES.length]
        : LATIN_PHRASES[index % LATIN_PHRASES.length];

      const row = {
        id: `gf-${idSlug}`.slice(0, 64),
        title: family,
        source_url: `https://fonts.google.com/specimen/${encodeURIComponent(family).replace(/%20/g, '+')}`,
        kind: 'google',
        license: 'OFL-1.1',
        license_url: OFL_LICENSE_URL,
        credit: designer,
        script,
        style,
        reason,
        phrase,
        family,
        font: fontRelPath,
        image: null,
        engine: script === 'Arabic' ? 'rtl' : 'ltr',
        tilt: 0,
        align: script === 'Arabic' ? 'right' : 'left',
        preset: style === 'display' ? 'headline' : style === 'sans' ? 'caption' : 'stack',
      };

      savedFonts.set(family, { font: fontRelPath, style, script });
      return row;
    } catch {
      return null;
    }
  }

  // Collect Arabic families (target + reserve)
  const arabicRows = [];
  for (let i = 0; i < arabicPool.length && arabicRows.length < TARGET_ARABIC; ) {
    const needed = TARGET_ARABIC - arabicRows.length;
    const batch = arabicPool.slice(i, i + Math.min(CONCURRENCY, needed));
    i += batch.length;
    const res = await mapPool(batch, batch.length, (entry, idx) => processGoogleFamily(entry, 'Arabic', i + idx));
    for (const r of res) {
      if (r) arabicRows.push(r);
    }
  }

  // Collect Latin families (target + reserve)
  const latinRows = [];
  for (let i = 0; i < latinPool.length && latinRows.length < TARGET_LATIN; ) {
    const needed = TARGET_LATIN - latinRows.length;
    const batch = latinPool.slice(i, i + Math.min(CONCURRENCY, needed));
    i += batch.length;
    const res = await mapPool(batch, batch.length, (entry, idx) => processGoogleFamily(entry, 'Latin', i + idx));
    for (const r of res) {
      if (r) latinRows.push(r);
    }
  }

  // 2. Verify curated external link references (inuse, foundry, blog, signage, calligraphy)
  const fallbackByScript = {
    Latin: latinRows[0] || null,
    Arabic: arabicRows[0] || null,
  };

  const refResults = await mapPool(CURATED_REFERENCES, CONCURRENCY, async (ref) => {
    try {
      const htmlBytes = await io.get(ref.source_url);
      const html = decoder.decode(htmlBytes);
      if (html.length < 500) return null;
      if (ref.expectText && !html.toLowerCase().includes(ref.expectText.toLowerCase())) {
        return null;
      }

      const resolved = savedFonts.get(ref.substituteFamily);
      const fallback = fallbackByScript[ref.script];
      if (!resolved && !fallback) return null;

      const family = resolved ? ref.substituteFamily : fallback.family;
      const font = resolved ? resolved.font : fallback.font;

      return {
        id: ref.id.slice(0, 64),
        title: ref.title,
        source_url: ref.source_url,
        kind: ref.kind,
        license: 'Link only',
        license_url: null,
        credit: `${ref.sourceCredit}; specimen preview in OFL ${family}`,
        script: ref.script,
        style: ref.style,
        reason: ref.reason,
        phrase: ref.phrase,
        family,
        font,
        image: null,
        engine: ref.engine,
        tilt: ref.tilt,
        align: ref.align,
        preset: ref.preset,
      };
    } catch {
      return null;
    }
  });

  const linkRows = refResults.filter(Boolean);
  return [...arabicRows, ...latinRows, ...linkRows];
}
