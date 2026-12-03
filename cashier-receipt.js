// تصميم فاتورة الكاشير الحرارية — ملف واحد يستخدمه الكاشير (cashier.js) وصفحة المحاسبة (accounting.js)
// حتى تنطبع الفاتورة من المحاسبة بنفس شكلها في الكاشير بالضبط. أي تعديل على شكل الفاتورة يصير هنا.
(function () {
  let allProducts = [];
  let invoiceLang = 'ar';
  function formatDate(timestamp) {
    return new Date(timestamp).toLocaleDateString(invoiceLang !== 'ar' ? 'en-GB' : 'ar-KW-u-ca-gregory', { calendar: 'gregory', year: 'numeric', month: '2-digit', day: '2-digit' });
  }
  function formatTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString(invoiceLang !== 'ar' ? 'en-GB' : 'ar-KW-u-ca-gregory', { calendar: 'gregory', hour: '2-digit', minute: '2-digit' });
  }
  const InvoiceCancellation = window.InvoiceCancellation || { badge: () => '' };


    function escapeHtml(value) {
      return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }


    function formatNumberWithThreeDecimals(value) {
      return (parseFloat(value) || 0).toFixed(3);
    }


    function getOrderDeliveryFee(order) {
      return parseFloat(order?.deliveryFee ?? order?.deliveryPrice ?? 0) || 0;
    }


    function getItemGrossTotal(item) {
      const quantity = parseFloat(item?.quantity) || 0;
      const price = parseFloat(item?.price) || 0;
      const grossFromPrice = quantity * price;
      const storedGross = parseFloat(item?.grossTotal);
      if (!isNaN(storedGross) && storedGross > 0) return storedGross;
      return grossFromPrice;
    }


    function getItemDiscountAmount(item) {
      const storedDiscount = parseFloat(item?.discountAmount);
      if (!isNaN(storedDiscount) && storedDiscount > 0) return storedDiscount;

      const discountPercent = parseFloat(item?.discountPercent) || 0;
      if (discountPercent <= 0) return 0;

      return getItemGrossTotal(item) * (discountPercent / 100);
    }


    function getOrderItemsGrossTotal(order) {
      return (order?.items || []).reduce((sum, item) => sum + getItemGrossTotal(item), 0);
    }


    function getOrderDiscountTotal(order) {
      const itemsDiscountTotal = (order?.items || []).reduce((sum, item) => sum + getItemDiscountAmount(item), 0);
      if (itemsDiscountTotal > 0) return itemsDiscountTotal;

      const storedDiscount = parseFloat(order?.discountTotal);
      if (!isNaN(storedDiscount) && storedDiscount > 0) return storedDiscount;
      return 0;
    }

    function getItemOfferProduct(item) {
      if (!item?.productId || parseFloat(item?.originalPrice) > 0) return null;
      const product = allProducts.find(p => p && p.id === item.productId);
      if (!product || !String(product.offerLabel || '').trim()) return null;
      return Math.abs((parseFloat(product.price) || 0) - (parseFloat(item.price) || 0)) < 0.0005 ? product : null;
    }


    function getItemOfferUnitBefore(item) {
      const before = parseFloat(item?.originalPrice) || parseFloat(getItemOfferProduct(item)?.originalPrice) || 0;
      const price = parseFloat(item?.price) || 0;
      return before > price ? before : 0;
    }


    function getItemOfferSaving(item) {
      const before = getItemOfferUnitBefore(item);
      if (!before) return 0;
      return Math.round((before - (parseFloat(item.price) || 0)) * (parseFloat(item.quantity) || 0) * 1000) / 1000;
    }


    function getOrderOfferSavings(order) {
      const groups = new Map();
      (order?.items || []).forEach(item => {
        const amount = getItemOfferSaving(item);
        if (!(amount > 0)) return;
        const label = String(item.offerLabel || getItemOfferProduct(item)?.offerLabel || '').trim() || 'خصم';
        groups.set(label, (groups.get(label) || 0) + amount);
      });
      return [...groups.entries()]
        .map(([label, amount]) => ({ label, amount: Math.round(amount * 1000) / 1000 }))
        .sort((a, b) => (a.label === 'خصم') - (b.label === 'خصم'));
    }

    function getOrderOfferSplit(order) {
      const groups = new Map();
      let otherBefore = 0;
      const otherSavings = new Map();
      (order?.items || []).forEach(item => {
        const saving = getItemOfferSaving(item);
        const before = getItemGrossTotal(item) + saving;
        const label = saving > 0 ? (String(item.offerLabel || getItemOfferProduct(item)?.offerLabel || '').trim() || 'خصم') : '';
        if (label && label !== 'خصم') {
          const group = groups.get(label) || { label, title: `مجموع أصناف ${label.replace(/^خصم\s+/, '')}`, before: 0, saving: 0 };
          group.before += before;
          group.saving += saving;
          groups.set(label, group);
        } else {
          otherBefore += before;
          if (label) otherSavings.set(label, (otherSavings.get(label) || 0) + saving);
        }
      });
      if (!groups.size) return null;
      const r3 = value => Math.round(value * 1000) / 1000;
      return {
        groups: [...groups.values()].map(group => ({ ...group, before: r3(group.before), saving: r3(group.saving), after: r3(group.before - group.saving) })),
        otherBefore: r3(otherBefore),
        otherSavings: [...otherSavings.entries()].map(([label, amount]) => ({ label, amount: r3(amount) }))
      };
    }

    function offerSplitTotalsMarkup(split, row) {
      let html = '';
      split.groups.forEach(group => {
        html += row(group.title, `${group.before.toFixed(3)} د.ك`, '');
        html += row(group.label, `-${group.saving.toFixed(3)} د.ك`, 'discount');
        html += row('الإجمالي', `${group.after.toFixed(3)} د.ك`, 'subtotal');
      });
      if (split.otherBefore > 0) html += row('مجموع الأصناف الأخرى', `${split.otherBefore.toFixed(3)} د.ك`, '');
      split.otherSavings.forEach(entry => { html += row(entry.label, `-${entry.amount.toFixed(3)} د.ك`, 'discount'); });
      return html;
    }


    function getOrderItemsNetTotal(order) {
      // Orders edited from accounting keep the item rows at their gross value
      // and store the order-level discount in itemsNetTotal.  Prefer that
      // canonical value so a reprint never loses an accounting discount.
      const storedNetTotal = parseFloat(order?.itemsNetTotal ?? order?.netTotal);
      if (!isNaN(storedNetTotal) && storedNetTotal >= 0) return storedNetTotal;
      return (order?.items || []).reduce((sum, item) => sum + (parseFloat(item?.total) || 0), 0);
    }


    function getOrderGrandTotal(order) {
      // `total` is the amount actually charged.  It is updated by the
      // accounting screen when a manager discount is applied.
      const storedTotal = parseFloat(order?.total ?? order?.grandTotal);
      if (!isNaN(storedTotal) && storedTotal >= 0) return storedTotal;
      return getOrderItemsNetTotal(order) + getOrderDeliveryFee(order);
    }


    function getPaymentMethodLabel(method, withIcon = true) {
      if (method === 'cash') return withIcon ? '💵 كاش' : 'كاش';
      if (method === 'online') return withIcon ? '💳 أونلاين' : 'أونلاين';
      if (method === 'knet') return withIcon ? '💳 كي-نت' : 'كي-نت';
      if (method === 'payment_link' || method === 'subscription') return withIcon ? '🔗 رابط دفع' : 'رابط دفع';
      return 'N/A';
    }


    function formatDeliveryDateWithDay(dateValue) {
      if (!dateValue) return '';
      const date = new Date(`${dateValue}T00:00:00`);
      const days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
      return `${days[date.getDay()]} ${date.getDate()} / ${date.getMonth() + 1} / ${date.getFullYear()}م`;
    }


    function formatDeliveryDisplayTime(timeValue) {
      if (!timeValue) return '-';
      const [hourPart, minutePart = '00'] = timeValue.split(':');
      const hour = parseInt(hourPart, 10);
      if (isNaN(hour)) return timeValue;
      // الساعة 12 هي وقت الظهر، وليست صباحاً أو مساءً.
      const period = hour === 12 ? 'ظهراً' : (hour > 12 ? 'مساءً' : 'صباحاً');
      const displayHour = hour % 12 || 12;
      return `${displayHour}:${minutePart} ${period}`;
    }


    function getInvoiceBusinessHeader(order = {}) {
      const branchIdentity = [
        order.branch,
        order.branchName,
        order.branchId,
        order.tableBranchId
      ]
        .map(value => String(value || '').trim())
        .filter(Boolean)
        .join(' ');

      if (/أبو\s*الحصانية|ابو\s*الحصانية|abu[_\s-]*hasaniya/i.test(branchIdentity)) {
        return `
          <div style="font-size: 18px; font-weight: bold; margin-bottom: 5px;">مطعم التين الطبيعي</div>
          <div style="font-size: 8px; line-height: 1.4;">
            الكويت، أبو الحصانية، مول ٣٠<br>
            22085886 | 99176512<br>
            @natural_figs
          </div>
        `;
      }

      if (/حولي|hawall[yi]|يرموك|yarmouk/i.test(branchIdentity)) {
        return `
          <div style="font-size: 18px; font-weight: bold; margin-bottom: 5px;">مخبز التين والزيتون</div>
          <div style="font-size: 8px; line-height: 1.4;">
            الكويت، اليرموك، ق٢ شارع ٢<br>
            22085889 | 65162277<br>
            @figsolives.kw
          </div>
        `;
      }

      return `
        <div style="font-size: 17px; font-weight: bold; margin-bottom: 5px;">صحي ولذيذ للتجهيزات الغذائية</div>
        <div style="font-size: 8px; line-height: 1.4;">
          الكويت، حولي، شارع تونس، مجمع علي فهد الخالد، دور الميزانين<br>
          66906605 | 22085888
        </div>
      `;
    }


    function buildThermalInvoicePrintHtml(invoiceContent, logoDataUrl = '') {
      const resolvedLogoSource = logoDataUrl || new URL('logo.png', window.location.href).href;
      const printableContent = invoiceContent.replace(
        /src=["']logo\.png["']/i,
        `src="${resolvedLogoSource}"`
      );
      return `
    <!DOCTYPE html>
    <html dir="rtl" lang="ar">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>طباعة الفاتورة</title>
      <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap" rel="stylesheet">
      <style>
        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }
        
        @page {
          size: 80mm auto;
          margin: 0;
        }
        
        html, body {
          margin: 0;
          padding: 0;
          width: 80mm;
          height: auto;
        }
        
        body {
          font-family: 'Cairo', sans-serif;
          background: white;
          padding: 3mm 2mm;
          font-size: 15px;
        }
        
        .thermal-invoice {
          width: 100%;
          max-width: 69mm;
          margin: 0 auto;
          padding: 0;
        }
        
        .thermal-invoice * {
          font-size: 15px !important;
          line-height: 1.5;
          letter-spacing: 0.3px;
        }

        /* ملاحظة طويلة بلا مسافات (مثل فلافل/3بيتزا/2لحم) كانت توسّع عمود الصنف وتدفع الكمية والسعر خارج الورق. */
        .thermal-invoice {
          overflow-wrap: anywhere;
          word-break: break-word;
        }
        .thermal-invoice table {
          table-layout: fixed;
          width: 100% !important;
        }
        /* الطابعة الحرارية تقسم الفاتورة الطويلة لصفحات، والمتصفح يكرر رأس الجدول (الصنف/الكمية/السعر) أول كل صفحة. */
        .thermal-invoice thead { display: table-row-group; }
        .thermal-invoice tr { break-inside: avoid; page-break-inside: avoid; }
        .thermal-invoice table:not(.notice-items) th:nth-child(2) { width: 13mm !important; }
        .thermal-invoice table:not(.notice-items) th:nth-child(3) { width: 17mm !important; }
        
        .thermal-invoice strong,
        .thermal-invoice b {
          font-size: 17px !important;
          font-weight: 700;
        }

        /* إشعار التحضير أخف من الفاتورة حتى لا يخرج مزدحماً من الورق الحراري. */
        .thermal-invoice .preparation-notice,
        .thermal-invoice .preparation-notice * {
          font-size: 11px !important;
          line-height: 1.35 !important;
        }
        .thermal-invoice .preparation-notice .notice-title,
        .thermal-invoice .preparation-notice .notice-title * {
          font-size: 15px !important;
          font-weight: 900;
        }
        .thermal-invoice .preparation-notice .notice-meta {
          display: flex;
          justify-content: space-between;
          gap: 5px;
          text-align: right;
          border-bottom: 1px dashed #999;
          padding-bottom: 5px;
          margin-bottom: 6px;
        }
        .thermal-invoice .preparation-notice .notice-section,
        .thermal-invoice .preparation-notice .notice-section * {
          text-align: center;
          font-size: 14px !important;
          font-weight: 900;
          margin: 6px 0;
        }
        .thermal-invoice .preparation-notice .notice-items {
          width: 100%;
          border-collapse: collapse;
          text-align: right;
        }
        .thermal-invoice .preparation-notice .notice-items th {
          border-bottom: 1px solid #000;
          padding: 3px 0;
          text-align: right;
        }
        .thermal-invoice .preparation-notice .notice-items th:last-child,
        .thermal-invoice .preparation-notice .notice-items td:last-child {
          width: 42px;
          text-align: center;
        }
        .thermal-invoice .preparation-notice .notice-items td {
          border-bottom: 1px dotted #aaa;
          padding: 4px 0;
        }
        .thermal-invoice .preparation-notice .notice-items small {
          display: block;
          font-size: 9px !important;
          font-weight: 400;
        }
        .thermal-invoice .preparation-notice .notice-schedule {
          text-align: center;
          font-size: 13px !important;
          font-weight: 900;
          margin-top: 9px;
          padding-top: 7px;
          border-top: 2px solid #000;
        }
        .thermal-invoice .preparation-notice .notice-schedule * {
          font-size: 13px !important;
          font-weight: 900;
        }
        .thermal-invoice .preparation-notice .notice-thanks {
          text-align: center;
          font-size: 12px !important;
          font-weight: 900;
          margin-top: 8px;
        }
        .thermal-invoice .preparation-notice .notice-thanks * { font-size: 12px !important; font-weight: 900; }
        
        @media print {
          html, body {
            height: auto;
            overflow: visible;
          }
          
          body {
            padding: 2mm;
            font-size: 15px;
          }
          
          .thermal-invoice {
            page-break-after: avoid;
          }
          
          .thermal-invoice * {
            font-size: 15px !important;
          }
          
          .thermal-invoice strong,
          .thermal-invoice b {
            font-size: 17px !important;
          }

          .thermal-invoice .preparation-notice,
          .thermal-invoice .preparation-notice * {
            font-size: 11px !important;
          }
        }
      </style>
    </head>
    <body>
      <div class="thermal-invoice">
        ${printableContent}
      </div>
    </body>
    </html>
  `;
    }

  // محتوى الفاتورة (داخل .thermal-invoice). options.products: منتجات الكاشير (لسعر العرض قبل الخصم لو ناقص).
  function invoiceInner(rawOrder, options = {}) {
    allProducts = Array.isArray(options.products) ? options.products : Object.values(options.products || {});
    invoiceLang = options.lang || 'ar';
    const order = { ...rawOrder, items: Array.isArray(rawOrder?.items) ? rawOrder.items : Object.values(rawOrder?.items || {}), phoneNumber: String(rawOrder?.phoneNumber || '') };

  const invoiceDeliveryFee = getOrderDeliveryFee(order);
  const invoiceItemsSubtotal = getOrderItemsGrossTotal(order);
  const invoiceDiscountTotal = getOrderDiscountTotal(order);
  const invoiceItemsNetTotal = getOrderItemsNetTotal(order);
  const invoiceGrandTotal = getOrderGrandTotal(order);
  const invoiceOfferSavings = getOrderOfferSavings(order);
  const invoiceOfferTotal = invoiceOfferSavings.reduce((sum, row) => sum + row.amount, 0);
  const invoiceOfferSplit = getOrderOfferSplit(order);

    return `
        <div style="text-align: center; border-bottom: 2px dashed #000; padding-bottom: 10px; margin-bottom: 10px;">
          <img src="logo.png" alt="الشعار" data-invoice-logo style="width: 100px; height: 100px; margin: 0 auto 10px auto; display: block; object-fit: contain; background: #fff;" onerror="this.style.display='none';">
          ${getInvoiceBusinessHeader(order)}
        </div>
        
        <div style="margin-bottom: 8px; border-bottom: 1px dashed #ccc; padding-bottom: 5px; font-size: 11px;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 2px;">
            <span>رقم الفاتورة: <strong>#${order.invoiceNumber}</strong>${InvoiceCancellation.badge(order)}</span>
            <span>التاريخ: ${formatDate(order.timestamp)}</span>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span>الكاشير: ${order.cashier}</span>
            <span>الوقت: ${formatTime(order.timestamp)}</span>
          </div>
        </div>
        
        <div style="background: #f9f9f9; padding: 5px; border-radius: 3px; margin-bottom: 8px; font-size: 11px;">
          <div style="font-weight: bold; border-bottom: 1px solid #eee; margin-bottom: 3px;">العميل: ${order.customerName}</div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 2px;">
            <span>📞 ${order.phoneNumber.replace(/^\+?965\s?/, '')}</span>
            <span style="background: #000; color: #fff; padding: 0 5px; border-radius: 2px;">${order.tableNumber ? `طاولة ${order.tableNumber}` : (order.orderType === 'delivery' ? 'توصيل' : 'استلام')}</span>
          </div>
          ${order.tableNumber ? `
            <div style="font-size: 10px; color: #92400e; margin-top: 4px;">
              🍽️ الطاولة: ${order.tableNumber}${order.tableLocation ? ` - ${order.tableLocation}` : ''}
            </div>
          ` : ''}
          <div style="display: flex; justify-content: space-between;">
            <span>${order.address ? `📍 ${order.address}` : ''}</span>
            <span style="background: #000; color: #fff; padding: 0 5px; border-radius: 2px;">${getPaymentMethodLabel(order.paymentMethod, false)}</span>
          </div>
          ${order.orderType === 'delivery' && order.deliveryDate ? `
            <div style="font-size: 10px; color: #166534; margin-top: 4px;">
              ⏱️ التوصيل: ${formatDeliveryDateWithDay(order.deliveryDate)}<br>
              <span style="display: inline-block; margin-top: 2px;">بين الساعة ${formatDeliveryDisplayTime(order.deliveryTimeFrom)} و ${formatDeliveryDisplayTime(order.deliveryTimeTo)}</span>
            </div>
          ` : ''}
          ${order.orderType === 'pickup' && order.pickupBranch ? `
            <div style="font-size: 10px; color: #1d4ed8; margin-top: 4px;">
              🛍️ فرع الاستلام: ${order.pickupBranch}
            </div>
          ` : ''}
        </div>

        <table style="width: 100%; border-collapse: collapse; font-size: 11px; table-layout: fixed; overflow-wrap: anywhere; word-break: break-word;">
          <thead>
            <tr>
              <th style="text-align: right; border-bottom: 1px solid #000; padding: 4px 0;">الصنف</th>
              <th style="text-align: center; width: 40px; border-bottom: 1px solid #000; padding: 4px 0;">الكمية</th>
              <th style="text-align: left; width: 60px; border-bottom: 1px solid #000; padding: 4px 0;">السعر</th>
            </tr>
          </thead>
          <tbody>
              ${order.items.map(item => `
              <tr>
                <td style="padding: 4px 0; border-bottom: 1px dotted #eee;">
                  <div style="font-weight: 700;">${item.productName}</div>
                  ${item.productNameEn ? `<div style="font-size: 9px; color: #666;">${item.productNameEn}</div>` : ''}
                  ${item.offerDeal && !String(item.productName || '').includes(item.offerDeal) ? `<div style="font-size: 10px; font-weight: 700; margin-top: 1px;">🎁 ${escapeHtml(item.offerDeal)}</div>` : ''}
                  ${getItemDiscountAmount(item) > 0 ? `<div style="font-size: 9px; color: #b91c1c;">خصم ${formatNumberWithThreeDecimals(item.discountPercent)}%: ${getItemDiscountAmount(item).toFixed(3)} د.ك</div>` : ''}
                  ${item.notes ? `<div style="font-size: 10px; color: #0066cc; margin-top: 2px; font-weight: 600;">📝 ${item.notes}</div>` : ''}
                </td>
                <td style="text-align: center; font-weight: bold; padding: 4px 0; border-bottom: 1px dotted #eee;">${item.quantity}</td>
                <td style="text-align: left; padding: 4px 0; border-bottom: 1px dotted #eee;">${formatNumberWithThreeDecimals((parseFloat(item.total) || 0) + getItemOfferSaving(item))}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div style="margin-top: 10px; border-top: 1px solid #000; padding-top: 5px; font-size: 11px;">
          ${invoiceOfferSplit ? offerSplitTotalsMarkup(invoiceOfferSplit, (label, value, kind) => `
            <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 2px;${kind === 'discount' ? ' font-weight: 700; color: #b91c1c;' : ''}${kind === 'subtotal' ? ' font-weight: 700; border-top: 1px solid #000; padding-top: 2px; margin-bottom: 6px;' : ''}">
              <span>${escapeHtml(label)}:</span>
              <span>${value}</span>
            </div>
          `) : `
          <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 2px;">
            <span>مجموع الأصناف:</span>
            <span>${(invoiceItemsSubtotal + invoiceOfferTotal).toFixed(3)} د.ك</span>
          </div>
          ${invoiceOfferSavings.map(row => `
            <div style="display: flex; justify-content: space-between; font-size: 12px; font-weight: 700; margin-bottom: 2px; color: #b91c1c;">
              <span>${escapeHtml(row.label)}:</span>
              <span>-${row.amount.toFixed(3)} د.ك</span>
            </div>
          `).join('')}`}
          ${invoiceDiscountTotal > 0 ? `
            <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 2px; color: #b91c1c;">
              <span>المبلغ المخصوم:</span>
              <span>-${invoiceDiscountTotal.toFixed(3)} د.ك</span>
            </div>
          ` : ''}
          ${invoiceDeliveryFee > 0 ? `
            <div style="display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 2px;">
              <span>رسوم التوصيل:</span>
              <span>${invoiceDeliveryFee.toFixed(3)} د.ك</span>
            </div>
          ` : ''}
          <div style="display: flex; justify-content: space-between; align-items: baseline; font-size: 14px; font-weight: 900; margin-top: 5px; border-top: 2px double #000; padding-top: 5px;">
            <span>${invoiceOfferSplit ? 'الإجمالي النهائي' : 'الإجمالي'}:</span>
            <span style="display: inline-flex; align-items: baseline; gap: 8px;">${invoiceOfferTotal > 0 ? `<s style="font-size: 10px; font-weight: 700;">${(invoiceGrandTotal + invoiceOfferTotal).toFixed(3)}</s>` : ''}<span>${invoiceGrandTotal.toFixed(3)} د.ك</span></span>
          </div>
          ${order.paymentMethod === 'cash' && (parseFloat(order.cashReceived) || 0) > 0 ? `
            <div style="display: flex; justify-content: space-between; font-size: 11px; margin-top: 5px;">
              <span>المستلم:</span>
              <span>${(parseFloat(order.cashReceived) || 0).toFixed(3)} د.ك</span>
            </div>
            <div style="display: flex; justify-content: space-between; font-size: 11px;">
              <span>الباقي:</span>
              <span>${(parseFloat(order.cashChange) || 0).toFixed(3)} د.ك</span>
            </div>
          ` : ''}
        </div>

        ${order.notes ? `
<div style="background: #fffbeb; border: 1px dashed #fbbf24; border-radius: 4px; padding: 8px; margin-top: 10px; font-size: 11px;">
  <div style="font-weight: bold; margin-bottom: 3px; color: #92400e;">📝 ملاحظات:</div>
  <div style="color: #451a03; line-height: 1.4;">${order.notes}</div>
</div>
` : ''}

        <div style="text-align: center; margin-top: 15px; border-top: 1px dashed #ccc; padding-top: 10px;">
          <div style="font-size: 11px; font-weight: bold;">شكراً لزيارتكم!</div>
          <div style="font-size: 9px; color: #666; margin-top: 3px;">صحتك أغلى ما تملك،، فتناول طعاماً صحياً.</div>
        </div>`;
  }

  window.CashierReceipt = { invoiceInner, printHtml: buildThermalInvoicePrintHtml, offerSplit: getOrderOfferSplit, offerSplitTotalsMarkup };
})();
