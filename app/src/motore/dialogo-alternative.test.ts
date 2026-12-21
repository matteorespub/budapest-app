import { describe,it,expect } from 'vitest';
import { criterioNelDialogo,argomentoConfronto } from './dialogo-alternative';
describe('linguaggio nelle alternative',()=>{
  it('recepisce il cambio di idea senza mantenere il criterio negato',()=>{
    expect(criterioNelDialogo('Non vogliamo mangiare, preferiamo una passeggiata entro 15 minuti')).toEqual({genere:'passeggiata',max:15,ambiguo:false});
  });
  it('chiede una scelta quando le categorie sono due',()=>{
    expect(criterioNelDialogo('Mangiare o fare una visita?').ambiguo).toBe(true);
  });
  it('distingue la domanda sui risultati da un nuovo filtro',()=>{
    expect(argomentoConfronto('Quale opzione è più comoda?')).toBe(true);
    expect(argomentoConfronto('Proviamo a fare una visita entro 20 minuti')).toBe(false);
  });
});
