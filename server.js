import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { createAzure } from '@ai-sdk/azure';
import { generateObject, generateText } from 'ai';
import { z } from 'zod';

// Resolve __dirname under ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load local environment variables from .env file
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and increase payload limits for large HTML templates
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Serve static frontend files from 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

/**
 * Helper to initialize the Azure OpenAI model dynamically.
 * Priority: Request Headers (from UI) > Environment Variables (.env)
 */
function getAzureModel(headers) {
  const resourceName = headers['x-azure-resource-name'] || process.env.AZURE_RESOURCE_NAME;
  const apiKey = headers['x-azure-api-key'] || process.env.AZURE_API_KEY;
  const deploymentName = headers['x-azure-deployment-name'] || process.env.AZURE_DEPLOYMENT_NAME;

  if (!resourceName || !apiKey || !deploymentName) {
    throw new Error(
      'Missing Azure OpenAI Configuration. Please provide Azure Resource Name, API Key, and Deployment Name ' +
      'either in the .env file or directly via the dashboard configuration panel.'
    );
  }

  // Initialize Vercel's Azure provider dynamically
  const azure = createAzure({
    resourceName: resourceName,
    apiKey: apiKey,
  });

  // Return the model deployment instance
  return azure(deploymentName);
}

/**
 * Design Token structured schema.
 * Meticulously defines color palettes, typography, spacing, CTA button stylings, 
 * and critical regulatory/disclaimer configurations specific to pharma/marketing emails.
 */
const DesignTokensSchema = z.object({
  branding: z.object({
    companyName: z.string().describe("Extracted pharmaceutical company, brand, or product name if found (e.g., CardioShield)"),
    themeType: z.enum(["pharma", "marketing", "corporate", "other"]).describe("Primary classification style of the template"),
  }),
  colors: z.object({
    primary: z.string().describe("Primary color (hex, rgb, or hsl) used for main headers, major borders, and key brand elements"),
    secondary: z.string().describe("Secondary supporting brand color"),
    accent: z.string().describe("Accent color or action color, typically used for CTA buttons or highlights"),
    backgroundBody: z.string().describe("Outer body canvas background color (the field surrounding the email container)"),
    backgroundContainer: z.string().describe("Inner container background color (typically white, #ffffff, or a very light gray)"),
    textPrimary: z.string().describe("Main heading color (usually a deep gray, slate, or brand dark color)"),
    textSecondary: z.string().describe("Body text color (usually readable charcoal or dark gray)"),
    textMuted: z.string().describe("Muted or legal text color used for disclaimers and tiny footer details"),
    border: z.string().describe("Standard thin border or divider color (e.g., #e2e8f0)"),
  }),
  typography: z.object({
    headingsFont: z.string().describe("Primary font-family used for main headings and titles"),
    bodyFont: z.string().describe("Primary font-family used for readable body copy and paragraphs"),
    headingSize: z.string().describe("Typical font-size for major section headings (e.g., 24px, 28px)"),
    bodySize: z.string().describe("Typical font-size for body paragraphs (e.g., 14px, 15px, 16px)"),
    lineHeightBody: z.string().describe("Standard line-height ratio for body text (e.g., 1.5, 1.6) for optimal legibility"),
    disclaimerSize: z.string().describe("Typical font-size for regulatory disclosures and footer text (e.g., 10px, 11px)"),
  }),
  layout: z.object({
    containerWidth: z.string().describe("Maximum width of the main container (typically 600px for emails)"),
    paddingContainer: z.string().describe("Standard padding inside the main body container sections (e.g., 20px, 30px)"),
    borderRadius: z.string().describe("Border radius applied to main blocks or visual cards (e.g., 6px, 8px)"),
    dividerStyle: z.string().describe("Style of visual separators or thin horizontal lines (e.g., 1px solid #e2e8f0)"),
  }),
  buttons: z.object({
    backgroundColor: z.string().describe("Primary CTA button background color"),
    textColor: z.string().describe("Primary CTA button text color"),
    padding: z.string().describe("Internal spacing/padding inside the button (e.g., 12px 24px)"),
    borderRadius: z.string().describe("Button border radius for rounded edges"),
    fontWeight: z.string().describe("CTA button font-weight (e.g., bold, 600, 700)"),
    textDecoration: z.string().describe("Button text decoration (usually 'none')"),
    shadow: z.string().describe("Box shadow styling if present (e.g., 0 4px 6px rgba(0,0,0,0.1))"),
  }),
  pharmaSpecifics: z.object({
    hasDisclaimerSection: z.boolean().describe("true if a distinct Safety Information (ISI), clinical, or legal disclaimer section is present"),
    disclaimerBackgroundColor: z.string().describe("Background color of the regulatory safety / ISI block"),
    regulatoryLinksStyle: z.string().describe("Descriptive style or color of prescribing info links (e.g., underlined, slate blue, bold)"),
    prescribingInfoButtonPresent: z.boolean().describe("true if there is a dedicated Prescribing Information button or standout link in the header/footer"),
  }),
  assets: z.object({
    logoUrl: z.string().nullable().optional().describe("URL of the primary brand/company logo found in the header or main section, or null if none"),
    footerLogoUrl: z.string().nullable().optional().describe("URL of the footer brand/company logo if present, or null if none"),
    bannerUrl: z.string().nullable().optional().describe("URL of the main hero banner or primary visual image if present, or null if none"),
    otherImages: z.array(z.object({
      url: z.string().describe("URL of the image"),
      altText: z.string().describe("Alt text or purpose description (e.g. secondary banner, clinical chart, social icon)"),
      width: z.string().nullable().optional().describe("Width attribute of the image (e.g., 600, 120)"),
      height: z.string().nullable().optional().describe("Height attribute of the image")
    })).nullable().optional().describe("List of other notable visual or structural images in the email"),
  }).nullable().optional().describe("Visual image assets found in the template that should be preserved or adapted"),
});

/**
 * Route: GET /api/sample
 * Reads the preloaded professional pharmaceutical email sample and returns it.
 */
app.get('/api/sample', (req, res) => {
  try {
    const sampleName = req.query.name || 'cardiovascular';
    let fileName = 'cardiovascular.html';
    if (sampleName === 'modcon') {
      fileName = 'ModCon TRO Emailer.html';
    }
    const filePath = path.join(__dirname, 'samples', fileName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Sample file not found.' });
    }
    const htmlContent = fs.readFileSync(filePath, 'utf8');
    res.json({ html: htmlContent });
  } catch (error) {
    console.error('Error reading sample file:', error);
    res.status(500).json({ error: 'Failed to retrieve sample template.' });
  }
});

/**
 * Route: POST /api/extract
 * Extracts visual design tokens from a provided HTML email template.
 */
app.post('/api/extract', async (req, res) => {
  try {
    const { html } = req.body;
    if (!html || html.trim() === '') {
      return res.status(400).json({ error: 'Please provide non-empty HTML content to extract tokens.' });
    }

    // Get the Azure model deployment
    const model = getAzureModel(req.headers);

    const systemPrompt = `You are an elite, highly detailed UI/UX Design System engineer specializing in digital email design.
Your task is to analyze the provided raw HTML email template and extract its core "design tokens".

Perform a rigorous analysis:
1. Examine all inline styles (e.g., style="background-color: #0c2340; font-size: 14px") and global <style> rules.
2. Identify the brand's primary colors, secondary elements, highlights, body backgrounds, text colors, and border dividers.
3. Map the typography values: font families, base body sizes, heading styles, and line heights.
4. Extract the layout guidelines, container sizing, section borders, and rounded corners.
5. Capture interactive button styles (colors, paddings, border radius, shadows).
6. Spot specific pharmaceutical/compliance structures (safety info blocks, regulatory details, Prescribing Information links, etc.) and extract their styles.
7. Identify all core brand image asset URLs: locate primary logos, secondary logos, main hero banner images, and other recurring visuals, and capture their absolute URLs into the "assets" schema. This guarantees brand imagery is preserved when building new campaign templates!

Provide the response as a valid, structured JSON object conforming strictly to the requested schema. Return accurate visual styles so an LLM can perfectly replicate this brand layout and visual feel.`;

    const result = await generateObject({
      model: model,
      schema: DesignTokensSchema,
      prompt: `Here is the raw HTML email template to extract design tokens from:\n\n${html}`,
      system: systemPrompt,
    });

    res.json({ success: true, tokens: result.object });
  } catch (error) {
    console.error('Token extraction failed:', error);
    res.status(500).json({ 
      error: error.message || 'An unexpected error occurred during design token extraction.' 
    });
  }
});

/**
 * Route: POST /api/generate
 * Synthesizes a new pharmaceutical or marketing email utilizing the extracted design tokens.
 */
/**
 * Builds the email-generation system prompt for a given variant style direction.
 * The base rules (compatibility, structure, compliance) are shared; the variantDirective
 * steers the creative treatment so each generated version feels distinct.
 */
function buildEmailSystemPrompt(tokens, variantDirective) {
  return `You are a world-class HTML email developer and pharmaceutical brand designer who builds award-winning, magazine-grade campaign emails (think the polish of Apple, Stripe, and top-tier biopharma launch creative).
Your mission is to generate a single, complete, self-contained, responsive HTML email that looks modern, premium, and visually striking while remaining fully compliant and ready to send.

THIS VERSION'S CREATIVE DIRECTION (make this version visibly distinct from other variants):
${variantDirective}

The visual layout and branding MUST STRICTLY obey the following design tokens (colors, typography, button styling, radius, spacing). Treat them as the brand's locked visual identity:
${JSON.stringify(tokens, null, 2)}

Strict Guidelines for the HTML Structure and Code:
1. MODERN, EYE-CATCHING AESTHETICS (top priority — the email must look stunning at first glance):
   - Build a clean, airy layout with GENEROUS WHITESPACE. Use a strong vertical rhythm and consistent section padding (28-40px). Never let content feel cramped.
   - Establish a bold TYPOGRAPHIC HIERARCHY: large confident headlines (28-40px, tight line-height, bold), clear sub-headers, comfortable body text (15-16px, line-height 1.6), and small uppercase eyebrow/kicker labels (11-12px, letter-spacing 1-2px) above key sections.
   - HERO must be a showstopper: use a rich gradient built from the brand's primary/secondary/accent tokens (e.g. background:linear-gradient(135deg, <primary>, <secondary>)), layered with a subtle darkening overlay if a banner image is present so headline text stays legible. Add a glowing, high-contrast CTA.
   - Use a CARD-BASED layout for content: rounded corners (use the token border-radius, default 12-16px), soft shadows (box-shadow:0 8px 24px rgba(0,0,0,0.08)), and thin 1px borders for separation. Cards should feel like floating panels on a light canvas.
   - Add STAT / METRIC CALLOUTS for clinical data — these are the hero visual anchors of the email and MUST look modern and eye-catching, NOT plain text rows separated by lines. Build each stat as its own self-contained CARD in a 2 or 3 column table row (stacking to full width on mobile), with ALL of the following:
       * A soft GRADIENT BACKGROUND on each card built from light tints of the brand tokens, e.g. style="background:#f5fbf8; background-image:linear-gradient(135deg, <accent>14, <secondary>0d);" (use low-opacity hex tints like '14'/'1a'/'0d' suffixes so text stays readable), rounded corners (border-radius 14-16px), a hairline 1px border in a tint of the accent, comfortable padding (18-22px), and a subtle shadow (box-shadow:0 6px 18px rgba(0,0,0,0.06)). Vary the gradient direction/hue slightly per card so the row feels lively.
       * A circular ICON BADGE at the top of each card (about 40-48px, border-radius:50%, with its OWN richer gradient fill from the brand accent/secondary, e.g. linear-gradient(135deg, <accent>, <secondary>), centered, with a soft glow shadow). Inside the badge place a relevant white symbol so the metric is instantly scannable — choose a fitting unicode glyph or emoji per metric, e.g. a clock/stopwatch for onset/time (⏱ or ⏲), a checkmark/target for efficacy or resolution (✓ or ◎), a shield/heart for safety/tolerability (♥ or ⛨), a lightning bolt for speed (⚡), a calendar for duration (▦). Render the glyph at ~20-22px, color #ffffff, line-height matching the badge height so it is vertically centered. Use a <table>/<td> with align/valign center (and an MSO-friendly fallback) so the circle and glyph render in Outlook.
       * The oversized NUMBER in the brand accent color (32-40px, bold, with the unit like 'min' or '%' rendered smaller at ~16px inline next to it), then a small UPPERCASE label beneath (11-12px, letter-spacing ~1px, muted/secondary text color). Keep any footnote daggers (†, ‡) as small superscripts.
       Do NOT separate stats with plain horizontal rules — the gradient cards with icon badges ARE the visual treatment. Keep the cards equal height and evenly spaced with ~12-16px gaps between columns.
   - Use ICON-STYLE BULLETS or small colored circular markers / checkmark accents for benefit lists instead of plain disc bullets. Pill-shaped colored BADGES (e.g. "FDA APPROVED", "PEDIATRICIAN RECOMMENDED") add credibility and pop.
   - CTA BUTTONS must be bold and tappable: use the exact token button styling, make them pill or softly-rounded, add a subtle shadow/glow, generous padding (16px 36px), min tap target ~44px. Center primary CTAs.
   - Use refined dividers (thin gradient or 1px tinted lines), accent top-borders on cards, and tasteful section background alternation (white vs a very light tint of the brand color) to create depth and rhythm.
   - Aim for a cohesive, harmonious palette derived ONLY from the tokens — never introduce random off-brand colors. Tints/shades of the brand colors are encouraged for backgrounds and accents.
2. EMAIL-CLIENT COMPATIBILITY & BULLETPROOF CODE (NON-NEGOTIABLE — the email MUST render correctly in Gmail, Apple Mail, Outlook desktop 2007-2021, Outlook.com, Yahoo, and mobile clients. Compatibility is more important than any visual flourish — never sacrifice it):
   - DOCTYPE & ROOT: Start with the XHTML transitional doctype: <!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"> and use <html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" lang="en"> so VML works in Outlook.
   - HEAD BOILERPLATE: Include <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">, <meta name="viewport" content="width=device-width, initial-scale=1">, <meta http-equiv="X-UA-Compatible" content="IE=edge">, and <meta name="x-apple-disable-message-reformatting">. Include this exact Outlook MSO block in <head>: <!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->. Add MSO line-height/spacing resets and table { border-collapse:collapse } in an <!--[if mso]> conditional style.
   - INLINE EVERYTHING: ALL critical styling MUST be inline on the tags. A <style> block in <head> may ONLY hold @media responsive rules and progressive enhancements — never rely on it for core layout, because Gmail/Outlook strip or limit it.
   - TABLE LAYOUT ONLY: Build the ENTIRE layout with nested <table role="presentation" cellpadding="0" cellspacing="0" border="0">. NEVER use flexbox, CSS grid, position:absolute/fixed, float, negative margins, or CSS columns for layout (they break in Outlook). A full-width outer wrapper table (width="100%", bgcolor set) wraps a centered fixed-width container table set to the token containerWidth (default 600px) with align="center". Set explicit width attributes AND inline width styles on the container and column cells.
   - BULLETPROOF BUTTONS: Every CTA must use the VML bulletproof technique so it renders in Outlook: an <a> styled with inline background-color (NOT just gradient), padding, color, border-radius, font, and display:inline-block — wrapped in an <!--[if mso]><v:roundrect ...><![endif]--> / <![if !mso]> fallback so Outlook draws the rounded filled button. The button bgcolor MUST be a solid token color.
   - GRADIENTS NEED A SOLID FALLBACK: Outlook ignores linear-gradient. Whenever you use background-image:linear-gradient(...), you MUST also set a solid background-color (and on table cells, the bgcolor attribute) FIRST as the fallback, so Outlook shows a clean solid color. Reserve gradients for decorative areas (hero band, stat-card/icon-badge backgrounds) — never put readable text on a gradient that lacks a solid fallback behind it.
   - IMAGES: Every <img> MUST have explicit width (and height where known), style="display:block; border:0; outline:none; text-decoration:none;", and meaningful alt text (so the email is still useful with images off). Make hero/full-width images width="600" + style width:100%;height:auto. Do not rely on background-image for essential content.
   - FONTS & UNITS: Use ONLY web-safe font stacks from the tokens with fallbacks (e.g. Arial, Helvetica, sans-serif). No web fonts, no @font-face, no external CSS/JS, no <link>. Use px units (not rem/em) and hex colors (not modern color functions). Keep CSS to email-safe properties.
   - ICON GLYPHS: Inside icon badges, prefer simple, widely-supported symbols. The colored circle must look correct even if the glyph itself fails to render in a given client — never depend on the glyph for meaning (the number/label already carries it).
   - RESPONSIVE: Include @media (max-width:600px) rules to stack multi-column rows to full width, make CTAs full-width, reduce padding (~20px), and scale the hero headline. Use class-based hooks for the @media rules while keeping desktop styles inline.
   - SIZE: Keep total HTML comfortably under 100KB to avoid Gmail clipping. No HTML comments other than the MSO conditionals. Valid, well-formed, self-closed void tags.
3. PHARMACEUTICAL & COMPLIANCE STRUCTURE (Critical for Pharma Trust):
   - PREHEADER: Include a hidden preheader text snippet right after the opening <body> (with display:none + preheader hack spacing).
   - HEADER: Clean brand header with the company/brand name, an optional scientific briefing eyebrow label, and a clearly visible "Prescribing Information" link/button (styled per tokens). If 'tokens.assets.logoUrl' is present, you MUST include it as a styled <img> in a properly aligned header cell (e.g. height auto, max-height ~48px).
   - HERO SECTION: A richly colored gradient hero with a strong clinical hook headline, a concise supporting line, and a prominent CTA button styled EXACTLY per tokens. If 'tokens.assets.bannerUrl' is present, place this banner image at the top of / immediately above the hero, fully responsive (width:100%; height:auto; display:block; border:0;).
   - BODY SECTION: Well-structured content cards with clear section headings, the stat callouts and benefit lists described above, and where appropriate a clean, modern data table (e.g. efficacy comparison or key study points) with light borders, comfortable cell padding, and a subtly tinted header row. If 'tokens.assets.otherImages' are present (clinical charts/figures), place them inside relevant content cards, preserving their original URLs.
   - IMPORTANT SAFETY INFORMATION (ISI) BLOCK: If 'hasDisclaimerSection' is true, create a distinct, highly readable regulatory block with a light background (matching tokens.pharmaSpecifics.disclaimerBackgroundColor) and clear small-caps headings like "INDICATION", "CONTRAINDICATIONS", and "WARNINGS & PRECAUTIONS". Keep it legible but visually separated from the marketing content.
   - COMPLIANCE FOOTER: A realistic pharmaceutical regulatory footer with US license statements, FDA requirements, prescribing information links, company address, and standard "Unsubscribe" / "Update Preferences" controls, set in muted small text. If 'tokens.assets.footerLogoUrl' is present, include it as a styled <img> (e.g. width ~120) at the bottom of the footer.
4. RESPONSE FORMAT:
    - Output ONLY the raw HTML code. Do NOT wrap it in markdown code blocks (such as triple backticks html), do not write introductory text, and do not write explanatory summaries. Start directly with the doctype and end with "</html>".`;
}

/**
 * Strips accidental markdown fences and trims to the actual HTML document.
 */
function cleanGeneratedHtml(text) {
  let html = (text || '').trim();
  if (html.startsWith('```html')) html = html.substring(7);
  else if (html.startsWith('```')) html = html.substring(3);
  if (html.endsWith('```')) html = html.substring(0, html.length - 3);
  return html.trim();
}

// Distinct creative directions so the two generated versions look genuinely different.
const VARIANT_DIRECTIVES = [
  {
    id: 'A',
    label: 'Editorial Clinical',
    directive: `EDITORIAL CLINICAL — a refined, authoritative, "premium journal" aesthetic. Lots of calm whitespace, a restrained single-direction gradient hero, elegant serif-or-clean-sans headline hierarchy, generous margins, and understated stat cards with soft tints. Prioritise trust, clarity, and a sophisticated, uncluttered editorial feel. Left-aligned headlines, a single accent color used sparingly for emphasis.`,
  },
  {
    id: 'B',
    label: 'Bold Modern',
    directive: `BOLD MODERN — an energetic, vibrant, high-impact launch aesthetic. A larger, richer multi-stop gradient hero, bigger and bolder headlines, punchy fully-saturated stat cards with prominent gradient icon badges, vivid pill badges, and strong color blocking between sections. Center-weighted, confident, and dynamic while still clean. Make it pop and feel like a flagship product launch.`,
  },
];

app.post('/api/generate', async (req, res) => {
  try {
    const { tokens, contentPrompt } = req.body;
    if (!tokens) {
      return res.status(400).json({ error: 'Design tokens are required to enforce visual styles.' });
    }
    if (!contentPrompt || contentPrompt.trim() === '') {
      return res.status(400).json({ error: 'Please provide content instructions or a topic for the new email.' });
    }

    // Get the Azure model deployment
    const model = getAzureModel(req.headers);

    const userPrompt = `Generate a new, stunning, fully email-client-compatible pharmaceutical/marketing email.

Content Campaign Brief:
${contentPrompt}`;

    // Generate both variants in parallel so the two distinct designs return together.
    const generations = await Promise.all(
      VARIANT_DIRECTIVES.map((v) =>
        generateText({
          model: model,
          prompt: userPrompt,
          system: buildEmailSystemPrompt(tokens, v.directive),
        })
      )
    );

    const variants = VARIANT_DIRECTIVES.map((v, i) => ({
      id: v.id,
      label: v.label,
      html: cleanGeneratedHtml(generations[i].text),
    }));

    if (variants.some((v) => !v.html)) {
      throw new Error('The model returned an empty template for one of the versions. Please try again.');
    }

    // Persist the design tokens (JSON) and both generated HTML versions to /output.
    let savedTo = null;
    try {
      savedTo = saveGenerationArtifacts(tokens, variants);
    } catch (saveErr) {
      console.error('Warning: failed to save generation artifacts to disk:', saveErr);
    }

    res.json({ success: true, variants, savedTo });
  } catch (error) {
    console.error('Email synthesis failed:', error);
    res.status(500).json({
      error: error.message || 'An unexpected error occurred during email generation.',
    });
  }
});

/**
 * Writes the design tokens and each generated HTML variant into a timestamped
 * folder under /output, returning the relative directory and file list.
 */
function saveGenerationArtifacts(tokens, variants) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const brand = (tokens?.branding?.companyName || 'email')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'email';

  const outDir = path.join(__dirname, 'output', `${stamp}_${brand}`);
  fs.mkdirSync(outDir, { recursive: true });

  const files = [];

  const tokensFile = 'design-tokens.json';
  fs.writeFileSync(path.join(outDir, tokensFile), JSON.stringify(tokens, null, 2), 'utf8');
  files.push(tokensFile);

  for (const v of variants) {
    const fileName = `email-version-${v.id}.html`;
    fs.writeFileSync(path.join(outDir, fileName), v.html, 'utf8');
    files.push(fileName);
  }

  const relDir = path.relative(__dirname, outDir);
  console.log(`Saved generation artifacts to ${relDir}: ${files.join(', ')}`);
  return { dir: relDir, files };
}

// Start the Express Server
app.listen(PORT, () => {
  console.log(`=============================================================`);
  console.log(`  Pharma/Marketing Email Token Engine running successfully!`);
  console.log(`  Access dashboard locally: http://localhost:${PORT}`);
  console.log(`=============================================================`);
});
