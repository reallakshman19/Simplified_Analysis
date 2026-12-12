export function fitDocks(width,left,right,leftClosed,rightClosed,prefer='right'){
 const rail=40,gap=10,minCanvas=520,minimum={left:180,right:340};
 const available=Math.max(2*rail,width-minCanvas-gap);let l=leftClosed?rail:Math.max(minimum.left,left),r=rightClosed?rail:Math.max(minimum.right,right);
 const other=prefer==='left'?'right':'left';const size={left:l,right:r};
 if(size.left+size.right>available&&!leftClosed&&!rightClosed){const excess=size.left+size.right-available;size[other]=Math.max(minimum[other],size[other]-excess);}
 if(size.left+size.right>available&&size[prefer]>rail&&size[other]>rail&&minimum.left+minimum.right<=available)size[prefer]=Math.max(minimum[prefer],available-size[other]);
 if(size.left+size.right>available&&size[other]>rail)size[other]=rail;
 if(size.left+size.right>available&&size[prefer]>rail)size[prefer]=Math.max(minimum[prefer],available-size[other]);
 return {left:size.left,right:size.right,leftCollapsed:size.left===rail,rightCollapsed:size.right===rail,canvas:Math.max(0,width-gap-size.left-size.right)};
}
