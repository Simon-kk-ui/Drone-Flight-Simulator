// Keep row flipping and JPEG encoding off the physics/render thread.
export {}
let canvas:OffscreenCanvas, ctx:OffscreenCanvasRenderingContext2D, image:ImageData
self.onmessage=async ({data:{t,pixels,bitmap,width,height}})=>{
 let jpg:Blob|undefined
 try {
 if(!canvas||canvas.width!==width){
 canvas=new OffscreenCanvas(width,height)
 ctx=canvas.getContext('2d')!
 image=ctx.createImageData(width,height)
 }
 if(bitmap)ctx.drawImage(bitmap,0,0,width,height)
 else {
 const stride=width*4
 for(let i=0;i<height;i++)image.data.set(pixels.subarray(i*stride,(i+1)*stride),(height-1-i)*stride)
 ctx.putImageData(image,0,0)
 }
 jpg=await canvas.convertToBlob({type:'image/jpeg',quality:width<=480?.68:.83})
 if(jpg.size>252000)jpg=await canvas.convertToBlob({type:'image/jpeg',quality:.57})
 }finally{
 bitmap?.close()
 self.postMessage({t,pixels,jpg:jpg&&jpg.size<262136?jpg:null},{transfer:pixels?[pixels.buffer]:[]})
 }
}
