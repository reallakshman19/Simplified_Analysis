import { create } from 'zustand';
export const useBoxStore=create(set=>({rect:null,setRect:rect=>set({rect})}));
