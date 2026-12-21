import { registraSimulazione } from '../simulato';
// La modalità di prova non inventa un menù reale per il locale chiesto.
registraSimulazione('cercatore.menu', () => ({ locali: [], fonti: [] }));
