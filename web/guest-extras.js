// Guest extras: languages, dish details, call button and printable summary.
(() => {
  const WORDS = {
    ne: { 'Service': 'सेवा', 'Call waiter': 'वेटर बोलाउनुहोस्', 'Request bill': 'बिल माग्नुहोस्', 'Rate your experience': 'हाम्रो सेवा मूल्याङ्कन गर्नुहोस्', 'Sent. Thank you!': 'पठाइयो। धन्यवाद!', 'Already sent. Please wait.': 'पठाइसकिएको छ। कृपया पर्खनुहोस्।', 'Not sent. Please call the restaurant.': 'पठाइएन। कृपया रेस्टुरेन्टमा फोन गर्नुहोस्।', 'Place order': 'अर्डर गर्नुहोस्', 'View order': 'अर्डर हेर्नुहोस्', 'Your order': 'तपाईंको अर्डर', 'Where should we bring your order?': 'अर्डर कहाँ ल्याइदिऊँ?', 'Room or table number': 'कोठा वा टेबल नम्बर', 'Note for the kitchen': 'भान्साका लागि सन्देश', 'Find a dish or drink': 'खाना वा पेय खोज्नुहोस्', 'Order more': 'थप अर्डर', 'Cancel order': 'अर्डर रद्द गर्नुहोस्', 'Call restaurant': 'रेस्टुरेन्टमा फोन', 'Print summary': 'सारांश प्रिन्ट', 'Sent': 'पठाइयो', 'Received': 'प्राप्त', 'Preparing': 'बन्दैछ', 'Ready': 'तयार', 'On the way': 'आउँदैछ', 'Delivered': 'पुर्‍याइयो', 'Close': 'बन्द', 'Send this order to': 'यो अर्डर यहाँ पठाउने', 'Not accepted': 'स्वीकार भएन', 'Cancelled': 'रद्द', 'An earlier order was not accepted.': 'पहिलेको एउटा अर्डर स्वीकार भएन।', 'Total': 'जम्मा' },
    zh: { 'Service': '服务', 'Call waiter': '呼叫服务员', 'Request bill': '请求结账', 'Rate your experience': '请评价本次服务', 'Sent. Thank you!': '已发送，谢谢！', 'Already sent. Please wait.': '已发送过，请稍候。', 'Not sent. Please call the restaurant.': '发送失败，请致电餐厅。', 'Place order': '下单', 'View order': '查看订单', 'Your order': '您的订单', 'Where should we bring your order?': '请问送到哪里？', 'Room or table number': '房号或桌号', 'Note for the kitchen': '给厨房的备注', 'Find a dish or drink': '搜索菜品或饮料', 'Order more': '继续点餐', 'Cancel order': '取消订单', 'Call restaurant': '致电餐厅', 'Print summary': '打印订单', 'Sent': '已发送', 'Received': '已接单', 'Preparing': '制作中', 'Ready': '已备好', 'On the way': '配送中', 'Delivered': '已送达', 'Close': '关闭', 'Send this order to': '确认将订单送至', 'Not accepted': '未接单', 'Cancelled': '已取消', 'An earlier order was not accepted.': '之前的一个订单未被接受。', 'Total': '合计' }
  };
  let lang = 'en';
  try { lang = localStorage.getItem('restroorder.lang') || 'en'; } catch {}
  window.T = text => (WORDS[lang] && WORDS[lang][text]) || text;

  const bar = document.createElement('div');
  bar.className = 'guest-tools noprint';
  bar.innerHTML = '<select id="lang" aria-label="Language"><option value="en">English</option><option value="ne">नेपाली</option><option value="zh">中文</option></select>';
  document.querySelector('main').prepend(bar);

  // fixed labels: remember the English text so the guest can switch back
  const label = () => {
    document.documentElement.lang = lang;
    document.querySelectorAll('h2, label[for="location"], label[for="note"], label[for="menusearch"]').forEach(el => {
      if (el.children.length) return;
      el.dataset.en = el.dataset.en || el.textContent;
      if (WORDS.en?.[el.dataset.en] || WORDS.ne[el.dataset.en]) el.textContent = T(el.dataset.en);
    });
  };
  $('lang').value = lang;
  $('lang').onchange = () => {
    try { localStorage.setItem('restroorder.lang', $('lang').value); } catch {}
    location.reload(); // cart and draft are saved on the phone
  };
  label();

  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Dish details');
  dialog.className = 'dish';
  document.body.append(dialog);
  dialog.onclick = e => { if (e.target === dialog || e.target.closest('[data-close]')) dialog.close(); };
  window.showDish = item => {
    dialog.innerHTML = (item.image_url ? '<img src="' + esc(item.image_url) + '" alt="">' : '') +
      '<h2>' + esc(item.name) + '</h2><p><b>' + rs(item.price) + '</b></p><p>' + esc(item.description || '') + '</p>' +
      (item.allergens?.length ? '<p class="allergen-note">Allergens: ' + esc(item.allergens.join(', ')) + '</p>' : '') +
      '<button type="button" class="wide" data-close>' + T('Close') + '</button>';
    dialog.showModal();
  };
})();
