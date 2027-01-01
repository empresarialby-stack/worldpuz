// Permisos del panel. La cuenta principal (owner) los tiene todos. Los administradores
// gestionan el equipo, pero solo reparten permisos que ellos tienen.
const PERMISSIONS = {
  stats: 'Panel y estadísticas',
  users: 'Ver, suspender y reactivar usuarios',
  balances: 'Ajustar saldos de usuarios',
  accounts: 'Cambiar contraseñas y eliminar usuarios',
  finance: 'Revisar depósitos y retiros',
  plans: 'Crear y cambiar planes',
  roulette: 'Cambiar los premios de la ruleta',
  tasks: 'Crear tareas, fijar su valor, revisarlas y ajustar la racha',
  events: 'Eventos y rankings: crearlos, activarlos y fijar sus premios',
  library: 'Gestionar los puzzles',
  referrals: 'Ver referidos y liberar bonos',
  tickets: 'Responder tickets de soporte',
  community: 'Publicar noticias y avisos',
  settings: 'Ajustes, valor de la moneda y direcciones de depósito',
  audit: 'Ver el registro de auditoría'
};
const ALL = Object.keys(PERMISSIONS);

function permissionsOf(admin) {
  if (admin.role === 'owner') return ALL;
  try { return JSON.parse(admin.permissions).filter(p => ALL.includes(p)); } catch { return []; }
}

module.exports = { PERMISSIONS, ALL, permissionsOf };
