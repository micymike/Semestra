const React = require('react');
const { Text } = require('react-native');

function IconSymbol({ name, ...props }) {
  return React.createElement(Text, props, name);
}

module.exports = { IconSymbol };
