const { withAndroidManifest } = require('expo/config-plugins');

const SCREEN_FEATURES = [
  'android.hardware.screen.portrait',
  'android.hardware.screen.landscape',
];

module.exports = function withOptionalScreenFeatures(config) {
  return withAndroidManifest(config, async (config) => {
    const manifest = config.modResults.manifest;

    manifest['uses-feature'] = manifest['uses-feature'] || [];

    for (const name of SCREEN_FEATURES) {
      const existing = manifest['uses-feature'].find(
        (feature) => feature.$?.['android:name'] === name,
      );

      if (existing) {
        existing.$['android:required'] = 'false';
      } else {
        manifest['uses-feature'].push({
          $: {
            'android:name': name,
            'android:required': 'false',
          },
        });
      }
    }

    return config;
  });
};
