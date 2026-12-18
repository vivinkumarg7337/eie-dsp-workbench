import {useEffect,useRef} from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
const math:Record<string,string>={'DFT and inverse':String.raw`X_k=\sum_{n=0}^{N-1}x_n e^{-j2\pi kn/N}`,'Autocorrelation':String.raw`r_{xx}[k]=\sum_n x[n]x[n-k]`,'Convolution':String.raw`y[n]=\sum_k h[k]x[n-k]`,'Aliasing':String.raw`f_a=\left|((f+f_s/2)\bmod f_s)-f_s/2\right|`,'Scalar Kalman':String.raw`\hat x_k=\hat x_k^-+K_k(z_k-\hat x_k^-)`};
export function Equation({name}:{name:string}){
 const ref=useRef<HTMLDivElement>(null);useEffect(()=>{if(ref.current&&math[name])katex.render(math[name],ref.current,{throwOnError:false,output:'htmlAndMathml'})},[name]);return math[name]?<div className="detail" ref={ref}/>:null
}
