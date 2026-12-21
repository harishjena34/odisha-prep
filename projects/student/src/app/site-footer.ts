import {pages} from './support';
import {Component,input,output,signal} from '@angular/core';
import type {Category} from './catalogue';

@Component({
 selector:'site-footer',templateUrl:'./site-footer.html',styleUrl:'./site-footer.css'
})
export class SiteFooter {
 readonly pages=pages;
 readonly groups=input<string[]>(['All']);
 readonly signedIn=input(false);
 readonly dashboard=output<'profile'|'history'|'stats'>();
 readonly category=output<Category|'All'>();
 readonly year=new Date().getFullYear();
 readonly topics=['About UtkalMock','Frequently asked questions','Payments & access','Account privacy'] as const;
 readonly topic=signal<number>(0);
 show(index:number,panel:HTMLDialogElement){
  this.topic.set(index);
  panel.showModal();
  panel.scrollTop=0;
 }
 top(){
  document.querySelector<HTMLElement>('header .brand')?.focus({preventScroll:true});
  window.scrollTo(0,0);
 }
}
