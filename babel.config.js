module.exports = function(api) {
  const plugins = [];
  
  // Strip console.log, console.debug, console.warn in production
  if (api.env('production')) {
    plugins.push([
      'transform-remove-console',
      { exclude: ['error', 'warn'] }
    ]);
  }
  
  return {
    presets: ['babel-preset-expo'],
    plugins,
  };
};
