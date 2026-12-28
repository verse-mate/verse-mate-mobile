module.exports = (api) => {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: ['./src/prototype/harness/stamp.js'],
  };
};
