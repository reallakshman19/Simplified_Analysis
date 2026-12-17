export function pageRows(rows,requested,size){
 const count=Math.max(1,Math.ceil(rows.length/size)),page=Math.min(count-1,Math.max(0,requested));
 return {rows:rows.slice(page*size,(page+1)*size),page,count};
}
