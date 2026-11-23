const React = require('react');
const { Text } = require('react-native');

function MaterialIcons({ name, ...props }) {
  console.log('MOCK MATERIAL ICON', name);
  return React.createElement(Text, props, name);
}

MaterialIcons.font = {};
module.exports = MaterialIcons;
module.exports.default = MaterialIcons;
