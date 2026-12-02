/*
 * Datos de la página que cambian a menudo. Edita aquí y vuelve a publicar con ./publicar_sitio.sh
 *
 *   precio: el texto tal cual se verá ("9,99 €"). Si lo dejas vacío, sale "Ver precio" y
 *           el botón lleva a la tienda.
 *   pantallas: cuántas a la vez (número). Vacío = no se muestra.
 */
var SITIO = {
  tienda: 'https://ixlicensing.tech',
  demo: 'https://ixlicensing.tech',
  // Soporte: enlace (WhatsApp, Telegram, correo con mailto:…). Vacío = se usa la tienda.
  soporte: '',
  planes: [
    { nombre: '1 mes', precio: '', pantallas: '' },
    { nombre: '3 meses', precio: '', pantallas: '' },
    { nombre: '6 meses', precio: '', pantallas: '', destacado: true },
    { nombre: '12 meses', precio: '', pantallas: '' }
  ]
};
