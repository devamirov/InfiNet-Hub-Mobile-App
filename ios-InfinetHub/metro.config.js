const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Configure Metro to use port 8083 (8082 is used by google-InfiNetHub)
config.server = {
  ...config.server,
  port: 8083,
};

module.exports = config;

