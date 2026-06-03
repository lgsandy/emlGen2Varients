// ==========================================================================
// AETHERTOKEN CLIENT-SIDE APPLICATIONS LOGIC
// ==========================================================================

// Safeguard check for local file system protocol (file://)
if (window.location.protocol === 'file:') {
  window.addEventListener('DOMContentLoaded', () => {
    document.getElementById('protocolWarning').classList.remove('hidden');
  });
  throw new Error('Local file protocol detected. Stopping execution.');
}

// Global State
let sourceHtml = '';
let extractedTokens = null;
let generatedHtml = '';            // HTML of the currently displayed version
let generatedVariants = [];        // [{ id, label, html }, ...]
let activeVariantIndex = 0;

// Preset Prompts mapping
const presets = {
  neuromax: `Launch campaign for NeuroMax® (sublingual migraine relief pen). 
Focus: Rapid onset of relief within 15 minutes, clinical trial data showing a 76% complete resolution rate at 2 hours, excellent tolerability profile with minor drowsiness, and a clear call to action for physicians to request a free demonstration kit.`,
  
  gastroease: `Announce FDA approval of GastroEase® (fast-acting acid reflux oral suspension). 
Focus: Full 24-hour acid suppression, comparative studies showing a 40% quicker relief time than standard chewable antacids, essential safety precautions regarding prolonged usage in patients with chronic kidney conditions, and a call to action to download the professional prescribing packet.`,
  
  allergy: `Launch campaign for AllerGard® (pediatric non-drowsy allergy syrup). 
Focus: 24-hour protection from seasonal pollen, grass, and pet dander, delicious allergen-free cherry flavor for high toddler compliance, pediatrician recommended #1 stamp, safety parameters specifying usage only for children 2 years and older, and a CTA to request practice starter samples.`
};

// DOM Elements
const configToggleBtn = document.getElementById('configToggleBtn');
const configPanel = document.getElementById('configPanel');
const azureResourceInput = document.getElementById('azureResource');
const azureKeyInput = document.getElementById('azureKey');
const azureDeploymentInput = document.getElementById('azureDeployment');
const saveCredsCheckbox = document.getElementById('saveCreds');
const saveCredsBtn = document.getElementById('saveCredsBtn');
const clearCredsBtn = document.getElementById('clearCredsBtn');

const btnUseSample = document.getElementById('btnUseSample');
const sampleDropdown = document.getElementById('sampleDropdown');
const btnUploadFile = document.getElementById('btnUploadFile');
const btnPasteRaw = document.getElementById('btnPasteRaw');
const sampleStatusBox = document.getElementById('sampleStatusBox');
const uploadArea = document.getElementById('uploadArea');
const pasteArea = document.getElementById('pasteArea');
const dragZone = document.getElementById('dragZone');
const fileInput = document.getElementById('fileInput');
const fileNameDisplay = document.getElementById('fileNameDisplay');
const selectedFileName = document.getElementById('selectedFileName');
const removeFileBtn = document.getElementById('removeFileBtn');
const rawHtmlTextarea = document.getElementById('rawHtmlTextarea');

const btnExtractTokens = document.getElementById('btnExtractTokens');
const extractSpinner = document.getElementById('extractSpinner');
const step2Card = document.getElementById('step2Card');
const campaignPrompt = document.getElementById('campaignPrompt');
const btnGenerateEmail = document.getElementById('btnGenerateEmail');
const generateSpinner = document.getElementById('generateSpinner');

const workspaceTabs = document.querySelectorAll('.tab-btn');
const tabViews = document.querySelectorAll('.tab-view');
const tokensEmptyState = document.getElementById('tokensEmptyState');
const tokensGrid = document.getElementById('tokensGrid');
const previewEmptyState = document.getElementById('previewEmptyState');
const previewContainer = document.getElementById('previewContainer');
const codeEmptyState = document.getElementById('codeEmptyState');
const codeContainer = document.getElementById('codeContainer');
const previewIFrame = document.getElementById('previewIFrame');
const codeOutput = document.getElementById('codeOutput');

const btnVpDesktop = document.getElementById('btnVpDesktop');
const btnVpMobile = document.getElementById('btnVpMobile');
const iframeWrapper = document.getElementById('iframeWrapper');
const btnCopyCode = document.getElementById('btnCopyCode');
const btnDownloadCode = document.getElementById('btnDownloadCode');
const btnDownloadTokens = document.getElementById('btnDownloadTokens');
const variantButtons = document.querySelectorAll('.variant-btn');
const savedNote = document.getElementById('savedNote');
const codeVersionLabel = document.getElementById('codeVersionLabel');

// ==========================================================================
// 1. CREDENTIALS MANAGEMENT
// ==========================================================================

// The credentials panel is optional in the markup. When it is absent the app
// simply relies on the server-side .env credentials, so every reference below
// is guarded against missing elements.
const hasCredentialUI = !!(azureResourceInput && azureKeyInput && azureDeploymentInput);

function setCredentialIndicator(active) {
  if (!configToggleBtn) return;
  const dot = configToggleBtn.querySelector('.pulse-dot');
  configToggleBtn.style.borderColor = active ? 'var(--accent-cyan)' : 'var(--border-color)';
  if (dot) {
    dot.style.backgroundColor = active ? 'var(--accent-emerald)' : 'var(--accent-cyan)';
    dot.style.boxShadow = active ? '0 0 8px var(--accent-emerald)' : '0 0 8px var(--accent-cyan)';
  }
}

function loadCredentials() {
  if (!hasCredentialUI) return;
  const resource = localStorage.getItem('aether_azure_resource') || '';
  const key = localStorage.getItem('aether_azure_key') || '';
  const deployment = localStorage.getItem('aether_azure_deployment') || '';

  if (resource || key || deployment) {
    azureResourceInput.value = resource;
    azureKeyInput.value = key;
    azureDeploymentInput.value = deployment;
    setCredentialIndicator(true);
  }
}

function saveCredentials() {
  if (!hasCredentialUI) return;
  if (saveCredsCheckbox && saveCredsCheckbox.checked) {
    localStorage.setItem('aether_azure_resource', azureResourceInput.value.trim());
    localStorage.setItem('aether_azure_key', azureKeyInput.value.trim());
    localStorage.setItem('aether_azure_deployment', azureDeploymentInput.value.trim());
  } else {
    localStorage.removeItem('aether_azure_resource');
    localStorage.removeItem('aether_azure_key');
    localStorage.removeItem('aether_azure_deployment');
  }

  if (configPanel) configPanel.classList.add('hidden');
  if (azureKeyInput.value.trim() !== '') setCredentialIndicator(true);

  showFloatingNotification('Credentials applied successfully!');
}

// Retrieve dynamic credential headers for APIs. Falls back to server .env when
// the credentials UI is not present or left blank.
function getCredentialHeaders() {
  const headers = {
    'Content-Type': 'application/json'
  };

  const resource = azureResourceInput ? azureResourceInput.value.trim() : '';
  const key = azureKeyInput ? azureKeyInput.value.trim() : '';
  const deployment = azureDeploymentInput ? azureDeploymentInput.value.trim() : '';

  if (resource) headers['x-azure-resource-name'] = resource;
  if (key) headers['x-azure-api-key'] = key;
  if (deployment) headers['x-azure-deployment-name'] = deployment;

  return headers;
}

// Toggle credentials dropdown drawer (only when the panel exists)
if (configToggleBtn && configPanel) {
  configToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    configPanel.classList.toggle('hidden');
  });

  configPanel.addEventListener('click', (e) => {
    e.stopPropagation(); // Prevent closing when clicking inside
  });

  document.addEventListener('click', () => {
    configPanel.classList.add('hidden'); // Close if clicking anywhere else
  });
}

function clearCredentials() {
  if (!hasCredentialUI) return;
  localStorage.removeItem('aether_azure_resource');
  localStorage.removeItem('aether_azure_key');
  localStorage.removeItem('aether_azure_deployment');

  azureResourceInput.value = '';
  azureKeyInput.value = '';
  azureDeploymentInput.value = '';

  setCredentialIndicator(false);
  if (configPanel) configPanel.classList.add('hidden');
  showFloatingNotification('Credentials cleared! Using .env defaults.', 'info');
}

if (saveCredsBtn) saveCredsBtn.addEventListener('click', saveCredentials);
if (clearCredsBtn) clearCredsBtn.addEventListener('click', clearCredentials);

// ==========================================================================
// 2. TEMPLATE SELECTOR & INPUT READERS
// ==========================================================================

// Initialise Sample Template out-of-the-box
async function loadSampleTemplate(name = 'cardiovascular') {
  try {
    const res = await fetch(`/api/sample?name=${name}`);
    const data = await res.json();
    if (data.html) {
      sourceHtml = data.html;
      sampleStatusBox.classList.add('active');
    } else {
      console.error('Failed to load sample template html');
    }
  } catch (err) {
    console.error('Error fetching sample template:', err);
  }
}

// Tab selections on the Step 1 inputs
btnUseSample.addEventListener('click', () => {
  toggleInputTabs(btnUseSample);
  sampleStatusBox.classList.add('active');
  uploadArea.classList.add('hidden');
  pasteArea.classList.add('hidden');
  loadSampleTemplate(sampleDropdown.value);
});

sampleDropdown.addEventListener('change', () => {
  loadSampleTemplate(sampleDropdown.value);
  showFloatingNotification(`Loaded template: ${sampleDropdown.options[sampleDropdown.selectedIndex].text}`);
});

btnUploadFile.addEventListener('click', () => {
  toggleInputTabs(btnUploadFile);
  sampleStatusBox.classList.remove('active');
  uploadArea.classList.remove('hidden');
  pasteArea.classList.add('hidden');
  
  // Clear out file upload memory
  if (fileInput.files.length > 0) {
    handleFileUpload(fileInput.files[0]);
  } else {
    sourceHtml = '';
  }
});

btnPasteRaw.addEventListener('click', () => {
  toggleInputTabs(btnPasteRaw);
  sampleStatusBox.classList.remove('active');
  uploadArea.classList.add('hidden');
  pasteArea.classList.remove('hidden');
  sourceHtml = rawHtmlTextarea.value;
});

rawHtmlTextarea.addEventListener('input', () => {
  sourceHtml = rawHtmlTextarea.value;
});

function toggleInputTabs(activeBtn) {
  [btnUseSample, btnUploadFile, btnPasteRaw].forEach(btn => btn.classList.remove('active'));
  activeBtn.classList.add('active');
}

// File Drag & Drop Events
dragZone.addEventListener('click', () => fileInput.click());

dragZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dragZone.classList.add('dragover');
});

dragZone.addEventListener('dragleave', () => {
  dragZone.classList.remove('dragover');
});

dragZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dragZone.classList.remove('dragover');
  if (e.dataTransfer.files.length > 0) {
    fileInput.files = e.dataTransfer.files;
    handleFileUpload(e.dataTransfer.files[0]);
  }
});

fileInput.addEventListener('change', () => {
  if (fileInput.files.length > 0) {
    handleFileUpload(fileInput.files[0]);
  }
});

function handleFileUpload(file) {
  if (file.type !== 'text/html' && !file.name.endsWith('.html')) {
    showFloatingNotification('Invalid format! Please upload an HTML (.html) file.', 'error');
    return;
  }
  
  selectedFileName.textContent = file.name;
  fileNameDisplay.classList.remove('hidden');
  dragZone.classList.add('hidden');
  
  const reader = new FileReader();
  reader.onload = (e) => {
    sourceHtml = e.target.result;
    showFloatingNotification(`File "${file.name}" uploaded successfully.`);
  };
  reader.readAsText(file);
}

removeFileBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  fileInput.value = '';
  sourceHtml = '';
  fileNameDisplay.classList.add('hidden');
  dragZone.classList.remove('hidden');
});

// ==========================================================================
// 3. EXTRACT DESIGN TOKENS (API /api/extract)
// ==========================================================================

btnExtractTokens.addEventListener('click', async () => {
  if (!sourceHtml || sourceHtml.trim() === '') {
    showFloatingNotification('Please load or paste an HTML template first!', 'error');
    return;
  }
  
  // Disable extract buttons & trigger visual spinners
  btnExtractTokens.disabled = true;
  extractSpinner.classList.remove('hidden');
  const originalText = btnExtractTokens.querySelector('.btn-text').textContent;
  btnExtractTokens.querySelector('.btn-text').textContent = 'Extracting System Design...';

  try {
    const response = await fetch('/api/extract', {
      method: 'POST',
      headers: getCredentialHeaders(),
      body: JSON.stringify({ html: sourceHtml })
    });
    
    const result = await response.json();
    
    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Failed to extract tokens.');
    }
    
    extractedTokens = result.tokens;
    renderTokensBoard(extractedTokens);
    
    // Activate Step 2 Synthesizer
    step2Card.classList.remove('disabled');
    btnGenerateEmail.disabled = false;
    btnGenerateEmail.classList.remove('disabled');
    
    // Auto-switch to the Extracted Tokens Tab and show board
    switchWorkspaceTab('tabTokens');
    showFloatingNotification('Design tokens extracted successfully!', 'success');
  } catch (error) {
    console.error('Extraction failed:', error);
    // Expand config dropdown if credentials are likely missing
    if (error.message.includes('Configuration')) {
      configPanel.classList.remove('hidden');
    }
    alert(`Token Extraction Error: ${error.message}`);
  } finally {
    btnExtractTokens.disabled = false;
    extractSpinner.classList.add('hidden');
    btnExtractTokens.querySelector('.btn-text').textContent = originalText;
  }
});

// Render extracted tokens to visual panel board
function renderTokensBoard(tokens) {
  // Brand details
  document.getElementById('tokBrandName').textContent = tokens.branding.companyName || 'Unknown Brand';
  document.getElementById('tokThemeType').textContent = tokens.branding.themeType;
  
  // Colors swatches
  updateColorSwatch('swatchPrimary', tokens.colors.primary, 'Primary Brand');
  updateColorSwatch('swatchSecondary', tokens.colors.secondary, 'Secondary');
  updateColorSwatch('swatchAccent', tokens.colors.accent, 'Accent / Highlight');
  updateColorSwatch('swatchBackgroundBody', tokens.colors.backgroundBody, 'Body Canvas Bg');
  updateColorSwatch('swatchBackgroundContainer', tokens.colors.backgroundContainer, 'Container Bg');
  updateColorSwatch('swatchTextPrimary', tokens.colors.textPrimary, 'Heading Text');
  
  // Typography
  document.getElementById('tokHeadingFont').textContent = tokens.typography.headingsFont;
  document.getElementById('tokBodyFont').textContent = tokens.typography.bodyFont;
  document.getElementById('tokHeadingSize').textContent = tokens.typography.headingSize;
  document.getElementById('tokBodySize').textContent = tokens.typography.bodySize;
  document.getElementById('tokLineHeight').textContent = tokens.typography.lineHeightBody;
  
  // Layout
  document.getElementById('tokWidth').textContent = tokens.layout.containerWidth;
  document.getElementById('tokPadding').textContent = tokens.layout.paddingContainer;
  document.getElementById('tokRadius').textContent = tokens.layout.borderRadius;
  document.getElementById('tokDivider').textContent = tokens.layout.dividerStyle;
  
  // Button preview token
  const btnDemo = document.getElementById('btnTokenDemo');
  btnDemo.style.backgroundColor = tokens.buttons.backgroundColor;
  btnDemo.style.color = tokens.buttons.textColor;
  btnDemo.style.padding = tokens.buttons.padding;
  btnDemo.style.borderRadius = tokens.buttons.borderRadius;
  btnDemo.style.fontWeight = tokens.buttons.fontWeight;
  btnDemo.style.textDecoration = tokens.buttons.textDecoration;
  btnDemo.style.boxShadow = tokens.buttons.shadow || 'none';
  
  document.getElementById('tokBtnBg').textContent = tokens.buttons.backgroundColor;
  document.getElementById('tokBtnText').textContent = tokens.buttons.textColor;
  document.getElementById('tokBtnPadding').textContent = tokens.buttons.padding;
  
  // Pharma Specifics
  document.getElementById('tokHasISI').textContent = tokens.pharmaSpecifics.hasDisclaimerSection ? 'Yes (true)' : 'No (false)';
  document.getElementById('tokISIBg').textContent = tokens.pharmaSpecifics.disclaimerBackgroundColor || 'None';
  document.getElementById('tokHasPILink').textContent = tokens.pharmaSpecifics.prescribingInfoButtonPresent ? 'Yes (true)' : 'No (false)';
  document.getElementById('tokRegStyle').textContent = tokens.pharmaSpecifics.regulatoryLinksStyle;
  
  // Graphical assets
  if (tokens.assets) {
    document.getElementById('tokLogoUrl').textContent = tokens.assets.logoUrl || 'None';
    document.getElementById('tokLogoUrl').title = tokens.assets.logoUrl || '';
    
    document.getElementById('tokFooterLogoUrl').textContent = tokens.assets.footerLogoUrl || 'None';
    document.getElementById('tokFooterLogoUrl').title = tokens.assets.footerLogoUrl || '';
    
    document.getElementById('tokBannerUrl').textContent = tokens.assets.bannerUrl || 'None';
    document.getElementById('tokBannerUrl').title = tokens.assets.bannerUrl || '';
  } else {
    document.getElementById('tokLogoUrl').textContent = 'None';
    document.getElementById('tokFooterLogoUrl').textContent = 'None';
    document.getElementById('tokBannerUrl').textContent = 'None';
  }
  
  // Reveal Grid, Hide Empty State
  tokensEmptyState.classList.add('hidden');
  tokensGrid.classList.remove('hidden');
}

function updateColorSwatch(elementId, colorHex, label) {
  const card = document.getElementById(elementId);
  card.querySelector('.swatch-preview').style.backgroundColor = colorHex;
  card.querySelector('.swatch-hex').textContent = colorHex;
  card.querySelector('.swatch-label').textContent = label;
}

// ==========================================================================
// 4. CAMPAIGN SYNTHESIZER PRESETS & LLM GENERATION (API /api/generate)
// ==========================================================================

// Load Presets on chips click
document.querySelectorAll('.preset-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.preset-chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    
    const presetKey = chip.getAttribute('data-preset');
    campaignPrompt.value = presets[presetKey];
  });
});

btnGenerateEmail.addEventListener('click', async () => {
  const contentBrief = campaignPrompt.value.trim();
  if (!contentBrief) {
    showFloatingNotification('Please write standard campaign details for the synthesis.', 'error');
    return;
  }
  if (!extractedTokens) {
    showFloatingNotification('No design tokens loaded. Please extract tokens first.', 'error');
    return;
  }
  
  // Disable generate controls
  btnGenerateEmail.disabled = true;
  generateSpinner.classList.remove('hidden');
  const originalText = btnGenerateEmail.querySelector('.btn-text').textContent;
  btnGenerateEmail.querySelector('.btn-text').textContent = 'Synthesizing Email Canvas...';
  
  try {
    const response = await fetch('/api/generate', {
      method: 'POST',
      headers: getCredentialHeaders(),
      body: JSON.stringify({
        tokens: extractedTokens,
        contentPrompt: contentBrief
      })
    });
    
    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || 'Failed to synthesize email.');
    }

    const variants = result.variants || (result.html ? [{ id: 'A', label: 'Version A', html: result.html }] : []);
    if (variants.length === 0 || variants.every(v => !v.html || v.html.trim() === '')) {
      throw new Error('The backend returned an empty email template. Please try again.');
    }

    generatedVariants = variants;
    activeVariantIndex = 0;

    // Reveal output panels
    codeEmptyState.classList.add('hidden');
    codeContainer.classList.remove('hidden');
    switchWorkspaceTab('tabPreview');
    previewEmptyState.classList.add('hidden');
    previewContainer.classList.remove('hidden');

    // Sync the version toggle buttons to the returned variants
    variantButtons.forEach((btn, i) => {
      const v = generatedVariants[i];
      if (v) {
        btn.textContent = `Version ${v.id}`;
        btn.title = v.label || '';
        btn.classList.toggle('hidden', false);
      } else {
        btn.classList.add('hidden');
      }
    });

    // Render the first version
    renderActiveVariant();

    // Surface where the files were saved on disk
    if (result.savedTo && result.savedTo.dir) {
      savedNote.textContent = `Saved to /${result.savedTo.dir}`;
      savedNote.title = `Files: ${(result.savedTo.files || []).join(', ')}`;
      savedNote.classList.remove('hidden');
    } else {
      savedNote.classList.add('hidden');
    }

    showFloatingNotification(`Generated ${generatedVariants.length} email version${generatedVariants.length > 1 ? 's' : ''}!`, 'success');
  } catch (error) {
    console.error('Synthesis failed:', error);
    alert(`Email Synthesis Error: ${error.message}`);
  } finally {
    btnGenerateEmail.disabled = false;
    generateSpinner.classList.add('hidden');
    btnGenerateEmail.querySelector('.btn-text').textContent = originalText;
  }
});

// Render the currently selected version into a fresh iframe and the code editor.
function renderActiveVariant() {
  const variant = generatedVariants[activeVariantIndex];
  if (!variant) return;

  generatedHtml = variant.html;

  // Raw HTML editor + version label
  codeOutput.textContent = generatedHtml;
  if (codeVersionLabel) codeVersionLabel.textContent = `Version ${variant.id}`;

  // Highlight the active version button
  variantButtons.forEach((btn) => {
    const idx = parseInt(btn.getAttribute('data-variant'), 10);
    btn.classList.toggle('active', idx === activeVariantIndex);
  });

  // Replace the iframe with a fresh one to avoid stale-render issues
  const wrapper = document.getElementById('iframeWrapper');
  const oldIframe = document.getElementById('previewIFrame');
  const newIframe = document.createElement('iframe');
  newIframe.id = 'previewIFrame';
  newIframe.sandbox = 'allow-same-origin allow-popups allow-scripts';
  newIframe.style.cssText = 'width:100%;height:100%;min-height:400px;border:none;background:#ffffff;display:block;';
  newIframe.srcdoc = generatedHtml;
  wrapper.replaceChild(newIframe, oldIframe);
}

// Version toggle buttons (see one version at a time)
variantButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const idx = parseInt(btn.getAttribute('data-variant'), 10);
    if (Number.isNaN(idx) || !generatedVariants[idx] || idx === activeVariantIndex) return;
    activeVariantIndex = idx;
    renderActiveVariant();
  });
});

// ==========================================================================
// 5. WORKSPACE TAB SWITCHER & VIEWPORTS
// ==========================================================================

workspaceTabs.forEach(tab => {
  tab.addEventListener('click', () => {
    const targetViewId = tab.getAttribute('data-tab');
    switchWorkspaceTab(targetViewId);
  });
});

function switchWorkspaceTab(viewId) {
  workspaceTabs.forEach(btn => {
    btn.classList.remove('active');
    if (btn.getAttribute('data-tab') === viewId) {
      btn.classList.add('active');
    }
  });
  
  tabViews.forEach(view => {
    view.classList.remove('active');
    if (view.id === viewId) {
      view.classList.add('active');
    }
  });
}

// Viewport modes for Visual Preview iframe
btnVpDesktop.addEventListener('click', () => {
  btnVpDesktop.classList.add('active');
  btnVpMobile.classList.remove('active');
  iframeWrapper.className = 'iframe-wrapper vp-desktop';
});

btnVpMobile.addEventListener('click', () => {
  btnVpMobile.classList.add('active');
  btnVpDesktop.classList.remove('active');
  iframeWrapper.className = 'iframe-wrapper vp-mobile';
});

// ==========================================================================
// 6. ACTION TRIGGERS & COPY UTILITIES
// ==========================================================================

// Copy color swatches directly
window.copyColor = function(swatchElement) {
  const hexCode = swatchElement.querySelector('.swatch-hex').textContent;
  navigator.clipboard.writeText(hexCode).then(() => {
    const hint = swatchElement.querySelector('.copy-hint');
    const originalText = hint.textContent;
    hint.textContent = 'COPIED!';
    hint.style.backgroundColor = 'var(--accent-emerald)';
    
    setTimeout(() => {
      hint.textContent = originalText;
      hint.style.backgroundColor = '';
    }, 1500);
  });
};

// Copy raw output HTML
btnCopyCode.addEventListener('click', () => {
  if (!generatedHtml) return;
  navigator.clipboard.writeText(generatedHtml).then(() => {
    const originalText = btnCopyCode.querySelector('.copy-code-text').textContent;
    btnCopyCode.querySelector('.copy-code-text').textContent = 'Code Copied!';
    
    setTimeout(() => {
      btnCopyCode.querySelector('.copy-code-text').textContent = originalText;
    }, 2000);
    showFloatingNotification('Prismatic HTML code copied to clipboard!', 'success');
  });
});

// Resolve a filename-safe brand slug from the extracted tokens
function getBrandSlug() {
  if (extractedTokens && extractedTokens.branding && extractedTokens.branding.companyName) {
    return extractedTokens.branding.companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'synced-email';
  }
  return 'synced-email';
}

// Trigger a client-side file download from a string blob
function downloadBlob(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Download the currently displayed version's HTML
btnDownloadCode.addEventListener('click', () => {
  if (!generatedHtml) return;
  const variant = generatedVariants[activeVariantIndex];
  const versionSuffix = variant ? `-version-${variant.id}` : '';
  downloadBlob(generatedHtml, `${getBrandSlug()}${versionSuffix}.html`, 'text/html;charset=utf-8;');
  showFloatingNotification('HTML template downloaded successfully.');
});

// Download the extracted design tokens as a JSON file
if (btnDownloadTokens) {
  btnDownloadTokens.addEventListener('click', () => {
    if (!extractedTokens) {
      showFloatingNotification('No design tokens available yet. Extract tokens first.', 'error');
      return;
    }
    downloadBlob(JSON.stringify(extractedTokens, null, 2), `${getBrandSlug()}-design-tokens.json`, 'application/json;charset=utf-8;');
    showFloatingNotification('Design tokens (JSON) downloaded successfully.', 'success');
  });
}

// Premium floating notification toast
function showFloatingNotification(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast-notification ${type}`;
  toast.innerHTML = `
    <div class="toast-body">
      <span class="toast-indicator"></span>
      <span class="toast-msg">${message}</span>
    </div>
  `;
  
  document.body.appendChild(toast);
  
  // Trigger CSS transition
  setTimeout(() => toast.classList.add('visible'), 50);
  
  // Remove after duration
  setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => document.body.removeChild(toast), 400);
  }, 3500);
}

// Inject Toast Styles directly into DOM for simplicity and modularity
const toastStyle = document.createElement('style');
toastStyle.textContent = `
.toast-notification {
  position: fixed;
  bottom: 24px;
  right: 24px;
  background: #0f172ae8;
  backdrop-filter: blur(15px);
  -webkit-backdrop-filter: blur(15px);
  border: 1px solid var(--border-color);
  border-radius: var(--border-radius-md);
  padding: 12px 20px;
  box-shadow: 0 10px 25px rgba(0,0,0,0.5);
  transform: translateY(100px) scale(0.9);
  opacity: 0;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  z-index: 9999;
}
.toast-notification.visible {
  transform: translateY(0) scale(1);
  opacity: 1;
}
.toast-body {
  display: flex;
  align-items: center;
  gap: 12px;
}
.toast-indicator {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--accent-cyan);
  box-shadow: 0 0 6px var(--accent-cyan);
}
.toast-notification.success .toast-indicator {
  background-color: var(--accent-emerald);
  box-shadow: 0 0 6px var(--accent-emerald);
}
.toast-notification.error .toast-indicator {
  background-color: #ef4444;
  box-shadow: 0 0 6px #ef4444;
}
.toast-msg {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-title);
}
`;
document.head.appendChild(toastStyle);

// ==========================================================================
// 7. APP STARTUP INITIALIZATION
// ==========================================================================
window.addEventListener('DOMContentLoaded', () => {
  // Load default saved credentials if any
  loadCredentials();
  
  // Set default initial campaign text
  campaignPrompt.value = presets.neuromax;
  
  // Load standard pharma template
  loadSampleTemplate();
});
