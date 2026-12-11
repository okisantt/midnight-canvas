// Single place for the values the page needs. Nothing secret lives here.
export const CONFIG = {
  // The two prices set on the Stripe product: dollars everywhere, reais for buyers in Brazil.
  priceUsd: 8,
  priceBrl: 46,
  // The Stripe payment link. The same address is written in every buy link of index.html.
  stripeUrl: 'https://buy.stripe.com/4gMaEWgAraOE0cFgKp3VC00',
  supportName: 'Oki Santt',
  supportUrl: 'https://br.pinterest.com/ookitasann/',
  sample: {
    en: 'assets/sample/midnight-canvas-sample-en.pdf',
    'pt-BR': 'assets/sample/midnight-canvas-amostra-pt-br.pdf',
  },
};
