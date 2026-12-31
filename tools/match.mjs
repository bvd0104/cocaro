// Cho hai mức máy đấu nhau để đo sức cờ: node tools/match.mjs <mức A> <mức B> <số ván>
import '../rules.js';
import '../ai.js';
const [a=3,b=2,games=10]=process.argv.slice(2).map(Number);
const rules=globalThis.caroRules(),ai=globalThis.caroAi(rules);
const score={A:0,B:0,draw:0},slowest={};let plies=0;
for(let g=0;g<games;g++){
  // Đổi bên đi trước sau mỗi ván.
  const levels=g%2?[b,a]:[a,b],moves=[];let end=null;
  while(!end){
    const level=levels[moves.length%2],began=performance.now();moves.push(ai.chooseMove(moves,level));
    slowest[level]=Math.max(slowest[level]||0,Math.round(performance.now()-began));
    end=rules.outcome(moves);
  }
  plies+=moves.length;
  if(!end.winner)score.draw++;else score[(end.winner===1)===(g%2===0)?'A':'B']++;
}
console.log(`Mức ${a} thắng ${score.A}, mức ${b} thắng ${score.B}, hòa ${score.draw}; trung bình ${Math.round(plies/games)} nước; lâu nhất (ms) ${JSON.stringify(slowest)}`);
