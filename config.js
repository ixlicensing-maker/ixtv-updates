/*
 * Datos de la página que cambian a menudo. Edita aquí y vuelve a publicar con ./publicar_sitio.sh
 *
 * Los precios se leen en vivo del producto de la tienda (producto 272 de ixlicensing.tech):
 * si cambian allí, la página los muestra sin volver a publicar. Los de «planes» son solo
 * por si la tienda no responde.
 */
var SITIO = {
  tienda: 'https://www.ixlicensing.tech/product/272',
  servicio: 'https://www.ixlicensing.tech/ixtv',
  demo: 'https://www.ixlicensing.tech/ixtv',
  // Soporte: enlace (WhatsApp, Telegram, correo con mailto:…). Vacío = se usa la tienda.
  soporte: 'https://www.ixlicensing.tech/support',
  pantallas: 3,
  // Lectura pública de la tienda (la misma clave pública que usa la web de la tienda).
  producto: { numero: 272, url: 'https://sknumpbqndzwinajuzda.supabase.co', clave: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNrbnVtcGJxbmR6d2luYWp1emRhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE5ODQyMzQsImV4cCI6MjA4NzU2MDIzNH0.MurDUfLFQHJDzY7yIInyKmPx8sPR6y1ZAMXZiVP24fs' },
  planes: [
    { nombre: '1 mes', meses: 1, precio: 15000 },
    { nombre: '3 meses', meses: 3, precio: 42000 },
    { nombre: '6 meses', meses: 6, precio: 80000 },
    { nombre: '12 meses', meses: 12, precio: 150000 }
  ]
};
