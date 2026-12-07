export const TOWER_FLOORS=Object.freeze({
  F0:{name:'Business & Experience',elevation:0,rooms:['REC','MKT','SALES','COM','SHOW','CLIENT','AUD','PRES','LOUNGE','COFFEE_F0','DINING_F0','PLAY_F0']},
  F1:{name:'Innovation',elevation:4.5,rooms:['RND','DEV','DATA','SEC','QA','DES','TRN','SKILL','ARC','LIB_F1']},
  F2:{name:'Executive',elevation:9,rooms:['DIR','OPS','PM','FIN','LEG','BOARD','TERRACE_F2','SMOKE_F2']}
});

export const VERTICAL_LINKS=Object.freeze([
  {id:'STAIR_A',type:'stairs',floors:['F0','F1','F2'],avatarTraversal:true},
  {id:'STAIR_B',type:'stairs',floors:['F0','F1','F2'],avatarTraversal:true},
  {id:'ELEV_A',type:'panoramic_elevator',floors:['F0','F1','F2'],avatarTraversal:true},
  {id:'ELEV_B',type:'service_elevator',floors:['F0','F1','F2'],avatarTraversal:true}
]);

export const TOWER_VIEW_STATES=Object.freeze(['TOWER','EXPLODED','FLOOR_F0','FLOOR_F1','FLOOR_F2','ROOM_ISOLATED','NAVIGATION']);

export function floorForDepartment(code){
  if(['MKT','SALES','COM','OPS'].includes(code))return 'F0';
  if(['RND','DEV','DATA','SEC','QA','DES','TRN','ARC'].includes(code))return 'F1';
  return 'F2';
}
