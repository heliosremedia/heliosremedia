import {CAPTURE_PACKAGES} from './team-pay-assignment-catalog.ts';

export type SuggestionKind='basic'|'pro'|'luxe'|'photos_only'|'video_only'|'split_photo'|'split_video'|'drone_only'|'zillow_3d'|'real_twilight';
export type Suggestion={kind:SuggestionKind; taskId:number; relatedTaskIds:number[]};
export type AssignmentReview='unknown_package'|'ambiguous_package'|'missing_coverage'|'unmapped_work'|'incomplete_capture';
export type VisitSuggestions={suggestions:Suggestion[]; review:AssignmentReview[]};
export type HubTask={taskId:number; productId:number; parentTaskId:number; teamMemberId:number; shoot:string|null; type:string; done:boolean};

const STANDALONE:Readonly<Partial<Record<number,SuggestionKind>>>={
  261096:'photos_only',261128:'photos_only',264438:'photos_only',271110:'photos_only',
  261099:'video_only',261125:'video_only',273318:'video_only',
  261094:'drone_only',261097:'drone_only',271219:'drone_only',314650:'drone_only',
  262077:'drone_only',343335:'drone_only',343354:'drone_only',343355:'drone_only',
  343373:'drone_only',343374:'drone_only',343375:'drone_only',345441:'drone_only',345442:'drone_only',345443:'drone_only',
  261098:'zillow_3d',264345:'real_twilight',290774:'real_twilight',
};
const sameAppointment=(a:HubTask,b:HubTask)=>!!a.shoot&&!!b.shoot&&
  a.shoot.replace(/(?:\.0+)?$/,'').replace(/^(\d{4}-\d\d-\d\dT\d\d:\d\d)$/,'$1:00')===
  b.shoot.replace(/(?:\.0+)?$/,'').replace(/^(\d{4}-\d\d-\d\dT\d\d:\d\d)$/,'$1:00');

/** Read-only. Takes a complete single-order task set, including other shooters.
 * Return only references assigned to the requested eligible shooter; never return the other
 * shooter's identity or task IDs. Appointment/set membership comes from the authenticated source. */
export function suggestVisitPay(tasks:readonly HubTask[],visitTaskIds:readonly number[],member:number,excludedOwner:number):VisitSuggestions {
  const suggestions:Suggestion[]=[], review=new Set<AssignmentReview>();
  if(!member||!excludedOwner||member===excludedOwner)return {suggestions,review:[]};
  const wanted=new Set(visitTaskIds);
  const assigned=tasks.filter(t=>wanted.has(t.taskId)&&t.teamMemberId===member);
  const byId=new Map(tasks.map(t=>[t.taskId,t]));
  const atVisit=new Set(assigned.map(t=>t.taskId));
  const packages=tasks.filter(t=>t.type==='package'&&!t.parentTaskId&&CAPTURE_PACKAGES[t.productId]);
  const available=new Set<number>(), uncertain=new Set<number>();

  for(const parent of packages){
    const spec=CAPTURE_PACKAGES[parent.productId]!;
    const children=tasks.filter(t=>t.type==='product'&&t.parentTaskId===parent.taskId);
    const local=children.filter(t=>atVisit.has(t.taskId));
    for(const child of local)available.add(child.taskId);
    if(!local.length)continue;
    const photos=children.filter(t=>t.productId===spec.photo);
    const films=spec.film?children.filter(t=>t.productId===spec.film):[];
    const anotherPossibleCore=children.some(t=>['photos_only','video_only'].includes(STANDALONE[t.productId]??'')&&!spec.includes.includes(t.productId));
    if(photos.length>1||films.length>1||anotherPossibleCore){review.add('ambiguous_package');continue;}
    const [photo]=photos,[film]=films;
    if(!photo?.teamMemberId||!photo.shoot||(spec.film&&(!film?.teamMemberId||!film.shoot))){review.add('missing_coverage');continue;}
    if(film&&!sameAppointment(photo,film)){review.add('ambiguous_package');continue;}
    if(local.some(t=>!spec.includes.includes(t.productId)))review.add('unmapped_work');
    const ownPhoto=atVisit.has(photo.taskId);
    const ownFilm=!!film&&atVisit.has(film.taskId);
    if((ownPhoto||ownFilm)&&packages.length>1){review.add('ambiguous_package');continue;}
    if((ownPhoto&&!photo.done)||(ownFilm&&!film?.done)){review.add('incomplete_capture');continue;}
    if(ownPhoto&&(!film||ownFilm)){
      suggestions.push({kind:spec.kind,taskId:photo.taskId,relatedTaskIds:local.filter(t=>spec.includes.includes(t.productId)).map(t=>t.taskId)});
    }else if(ownPhoto){
      suggestions.push({kind:'split_photo',taskId:photo.taskId,relatedTaskIds:[photo.taskId]});
    }else if(ownFilm&&film){
      suggestions.push({kind:'split_video',taskId:film.taskId,relatedTaskIds:[film.taskId]});
    }else if(local.some(t=>spec.includes.includes(t.productId))){
      // A third photographer assigned only bundled support work has no automatic duplicate specialty.
      review.add('unmapped_work');
    }
  }

  for(const t of assigned){
    if(available.has(t.taskId))continue;
    if(t.type==='package'){
      if(!CAPTURE_PACKAGES[t.productId])review.add('unknown_package');
      else if(!tasks.some(c=>c.parentTaskId===t.taskId&&c.teamMemberId===member))review.add('missing_coverage');
      continue;
    }
    if(t.type!=='product'||t.parentTaskId){
      if(!byId.has(t.parentTaskId)||t.type==='package'||!CAPTURE_PACKAGES[byId.get(t.parentTaskId)?.productId??0])
        review.add(t.parentTaskId?'unknown_package':'unmapped_work');
      else review.add('unmapped_work');
      continue;
    }
    // Detached records with the same product ID as a package component aren't proven extras.
    // If a complete order shows any such scheduled row, don't auto-pay it twice.
    if(packages.some(p=>CAPTURE_PACKAGES[p.productId]!.includes.includes(t.productId))){
      uncertain.add(t.taskId);review.add('ambiguous_package');continue;
    }
    const kind=STANDALONE[t.productId];
    const duplicates=assigned.filter(a=>!a.parentTaskId&&a.type==='product'&&a.productId===t.productId).length>1;
    if(kind&&duplicates){review.add('ambiguous_package');continue;}
    if(kind&&!t.done){review.add('incomplete_capture');continue;}
    if(kind)suggestions.push({kind,taskId:t.taskId,relatedTaskIds:[t.taskId]});
    else review.add('unmapped_work');
  }
  if(uncertain.size&&packages.length)return {suggestions:suggestions.filter(s=>!['basic','pro','luxe','split_photo','split_video'].includes(s.kind)),review:[...review]};
  return {suggestions,review:[...review]};
}
