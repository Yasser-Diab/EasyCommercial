import React from "react";
export const activationEmail = "yasserdiabhassan@gmail.com";

export function ManualApproval({en=true, company="", plan="", pending=false, renewal=false, showTitle=true}) {
  const subject = [renewal ? "EasyCommercial renewal" : "EasyCommercial account activation",company,plan].filter(Boolean).join(" · ");
  return <section className="ec-approval-contact" dir={en?"ltr":"rtl"}>
    {showTitle&&<strong>{pending ? en?"Awaiting approval":"في انتظار الموافقة" : en?"Activation and renewal":"تفعيل الحساب وتجديد الاشتراك"}</strong>}
    <span>{en ? "Email us with your company name to arrange payment and approval." : "لتنسيق السداد واعتماد الحساب، أرسل اسم شركتك إلى البريد التالي."}</span>
    <a dir="ltr" href={"mailto:"+activationEmail+"?subject="+encodeURIComponent(subject)}>{activationEmail}</a>
  </section>;
}
