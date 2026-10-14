const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');

const OUTPUT_FILENAME = "semestra_study_poster.jpg";
const MODEL = "community/scriptsnsenses-sys/flux-2-dev-free";
const API_KEY = process.env.POLLINATIONS_API_KEY;

async function testImageQuality() {
  if (!API_KEY) {
    console.error('❌ Missing API key. Set POLLINATIONS_API_KEY to use the selected Pollinations model.');
    process.exitCode = 1;
    return;
  }

  console.log('🧠 Crafting a Semestra study poster...');

  const systemPrompt = 'Create a polished portrait-format student-life poster. Show a Black college student studying at a desk, focused and confident, holding a smartphone toward the viewer. The phone screen clearly displays the exact word "Semestra" in large, correctly spelled letters. Books and notebooks are spread across the desk and stacked around the student, with a warm, inviting study space in the background. Editorial illustration, expressive details, rich colors, balanced poster composition, soft warm lighting. Keep the phone screen text unobstructed and do not add other text.';
  
  // URL encode the text so spaces and special characters don't break the HTTP request
  const encodedPrompt = encodeURIComponent(systemPrompt);
  
  const width = 768;
  const height = 1024;
  const seed = Math.floor(Math.random() * 100000); // Random seed ensures a unique iteration every run
  
  const targetUrl = `https://gen.pollinations.ai/image/${encodedPrompt}?width=${width}&height=${height}&model=${encodeURIComponent(MODEL)}&seed=${seed}`;

  
  console.log(`📡 Sending request to ${MODEL}...`);
  console.log(`🔗 Target URL: ${targetUrl}\n`);
  console.log(`⏳ Downloading image (this can take 5-10 seconds)...`);

  try {
    const outputPath = path.join(__dirname, OUTPUT_FILENAME);
    const writer = fs.createWriteStream(outputPath);

    // Fetch the image as a stream from the endpoint
    const response = await axios({
      url: targetUrl,
      method: 'GET',
      responseType: 'stream',
      headers: {
        Authorization: `Bearer ${API_KEY}`,
      },
    });

    await pipeline(response.data, fs.createWriteStream(outputPath));
    console.log(`\n✅ Success! Image saved locally to your project folder.`);
    console.log(`📂 File path: ${outputPath}`);

  } catch (error) {
    console.error('❌ API Request failed:', error.message);
    process.exitCode = 1;
  }
}

testImageQuality();
