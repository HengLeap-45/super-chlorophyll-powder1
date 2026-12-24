/* Tailwind theme. Loaded after the Tailwind CDN script on every page. */
tailwind.config = {
  theme: {
    extend: {
      colors: {
        emerald: {
          50: '#F0FAF4', 100: '#DDF3E6', 200: '#B9E6CD', 300: '#8BD3AC', 400: '#4DBB81',
          500: '#20A75F', 600: '#1A8A4E', 700: '#075A39', 800: '#064A2F', 900: '#053D28', 950: '#063B2B',
        },
        lime: { 50: '#F7FDEB', 100: '#EEFBD6', 200: '#DDF7AE', 300: '#CBF38A', 400: '#B8EF57', 500: '#9ED93E', 600: '#7FB52C' },
        gold: { 300: '#EBD39A', 400: '#E2C47C', 500: '#D8B45C', 600: '#B8923E' },
      },
      fontFamily: {
        sans: ['Inter', '"Noto Sans Khmer"', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', '"Noto Sans Khmer"', 'Inter', 'sans-serif'],
      },
      keyframes: {
        float: { '0%, 100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-18px)' } },
        float2: { '0%, 100%': { transform: 'translateY(0) translateX(0)' }, '50%': { transform: 'translateY(-14px) translateX(10px)' } },
      },
      animation: {
        float: 'float 6s ease-in-out infinite',
        float2: 'float2 9s ease-in-out infinite',
      },
    },
  },
};
