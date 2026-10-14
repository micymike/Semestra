import { renderToStaticMarkup } from 'react-dom/server';
import { MathMarkdownText } from '@/components/math-markdown.web';

describe('math-markdown web style units (temp verification)', () => {
  it('emits px line-height, not a unitless multiplier', () => {
    const html = renderToStaticMarkup(
      // @ts-expect-error div host element is web-only
      <MathMarkdownText text="hello" fontSize={13.5} lineHeight={21} color="#000000" />,
    );
    expect(html).toContain('line-height:21px');
    expect(html).toContain('font-size:13.5px');
    expect(html).not.toContain('line-height:21;');
    expect(html).toContain('<p>hello</p>');
  });
});
