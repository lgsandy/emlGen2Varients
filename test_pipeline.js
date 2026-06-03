import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createAzure } from '@ai-sdk/azure';
import { generateObject, generateText } from 'ai';
import { z } from 'zod';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const resourceName = process.env.AZURE_RESOURCE_NAME;
const apiKey = process.env.AZURE_API_KEY;
const deploymentName = process.env.AZURE_DEPLOYMENT_NAME;

console.log('=== Azure OpenAI Pipeline Diagnostic Test ===');
console.log('Resource Name   :', resourceName);
console.log('Deployment Name :', deploymentName);
console.log('---------------------------------------------\n');

if (!resourceName || !apiKey || !deploymentName) {
  console.error('ERROR: Credentials are missing in .env file!');
  process.exit(1);
}

// 1. Zod Schema
const DesignTokensSchema = z.object({
  branding: z.object({
    companyName: z.string(),
    themeType: z.enum(["pharma", "marketing", "corporate", "other"]),
  }),
  colors: z.object({
    primary: z.string(),
    secondary: z.string(),
    accent: z.string(),
    backgroundBody: z.string(),
    backgroundContainer: z.string(),
    textPrimary: z.string(),
    textSecondary: z.string(),
    textMuted: z.string(),
    border: z.string(),
  }),
  typography: z.object({
    headingsFont: z.string(),
    bodyFont: z.string(),
    headingSize: z.string(),
    bodySize: z.string(),
    lineHeightBody: z.string(),
    disclaimerSize: z.string(),
  }),
  layout: z.object({
    containerWidth: z.string(),
    paddingContainer: z.string(),
    borderRadius: z.string(),
    dividerStyle: z.string(),
  }),
  buttons: z.object({
    backgroundColor: z.string(),
    textColor: z.string(),
    padding: z.string(),
    borderRadius: z.string(),
    fontWeight: z.string(),
    textDecoration: z.string(),
    shadow: z.string(),
  }),
  pharmaSpecifics: z.object({
    hasDisclaimerSection: z.boolean(),
    disclaimerBackgroundColor: z.string(),
    regulatoryLinksStyle: z.string(),
    prescribingInfoButtonPresent: z.boolean(),
  }),
  assets: z.object({
    logoUrl: z.string().optional(),
    footerLogoUrl: z.string().optional(),
    bannerUrl: z.string().optional(),
    otherImages: z.array(z.object({
      url: z.string(),
      altText: z.string(),
      width: z.string().optional(),
      height: z.string().optional()
    })).optional(),
  }).optional(),
});

try {
  // Read ModCon template
  const modconPath = path.join(__dirname, 'samples', 'ModCon TRO Emailer.html');
  console.log(`Reading template: ${modconPath}...`);
  const htmlContent = fs.readFileSync(modconPath, 'utf8');

  const azure = createAzure({
    resourceName: resourceName,
    apiKey: apiKey,
  });
  const model = azure(deploymentName);

  // 2. Mock Extract
  console.log('\nSTEP 1: Testing Token Extraction...');
  const extractSystemPrompt = `You are an elite, highly detailed UI/UX Design System engineer specializing in digital email design.
Your task is to analyze the provided raw HTML email template and extract its core "design tokens".
Perform a rigorous analysis, and locate all brand assets.`;

  const extractResult = await generateObject({
    model: model,
    schema: DesignTokensSchema,
    prompt: `Here is the raw HTML email template to extract design tokens from:\n\n${htmlContent.substring(0, 10000)}`, // Truncated to fit standard token limits
    system: extractSystemPrompt,
  });

  const tokens = extractResult.object;
  console.log('Tokens Extracted Successfully! Brand Name:', tokens.branding.companyName);
  console.log('Extracted Colors:', JSON.stringify(tokens.colors, null, 2));
  console.log('Extracted Assets:', JSON.stringify(tokens.assets, null, 2));

  // 3. Mock Generate
  console.log('\nSTEP 2: Testing Email Generation...');
  const generateSystemPrompt = `You are a world-class HTML email developer and pharmaceutical marketing specialist.
Your mission is to generate a single, complete, self-contained, responsive HTML email template that is extremely beautiful.
Respect these tokens: ${JSON.stringify(tokens, null, 2)}.
Output ONLY raw HTML code. Do NOT wrap it in markdown code blocks.`;

  const generateResult = await generateText({
    model: model,
    prompt: 'Generate a new campaign for NeuroMax sublingual migraine pen.',
    system: generateSystemPrompt,
  });

  const generatedHtml = generateResult.text.trim();
  console.log('\nEmail Generated Successfully!');
  console.log('Generated HTML Length:', generatedHtml.length);
  console.log('Generated HTML Snippet (First 150 chars):\n', generatedHtml.substring(0, 150));
  
  if (generatedHtml.length < 50) {
    console.error('ERROR: Generated HTML is suspiciously short or empty!');
  } else {
    console.log('\n🎉 ALL PIPELINE TESTS PASSED PERFECTLY!');
  }

} catch (error) {
  console.error('\n❌ PIPELINE DIAGNOSTIC FAILED!');
  console.error('Error Message:', error.message);
  console.error('Error Stack  :\n', error.stack);
}
