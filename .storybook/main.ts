import type { StorybookConfig } from 'storybook-solidjs-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  addons: [],
  // Storybook 11 reads story sorting from here, not from the preview's
  // parameters.options.storySort.
  storySorts: [
    {
      method: 'alphabetical',
      order: ['Getting Started', 'Design System', 'Components', '*']
    }
  ],
  framework: {
    name: 'storybook-solidjs-vite',
    options: {}
  }
};

export default config;
