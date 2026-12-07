// The printed Payment Receipt.
//
// The document carries the GOKEYA palette and the exact label
// "Payment Receipt". Every number comes from the verified backend receipt, so
// the PDF can never say something the database does not.
//
// The built-in PDF fonts are used on purpose: a font that has to be downloaded
// would make the receipt fail on a phone with no connection.

import 'dart:typed_data';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../../core/config/money.dart';
import '../domain/payment_models.dart';

/// The approved GOKEYA palette.
final PdfColor kReceiptRoyal = PdfColor.fromInt(0xFF32105F);
final PdfColor kReceiptDeep = PdfColor.fromInt(0xFF1D0A36);
final PdfColor kReceiptGold = PdfColor.fromInt(0xFFD6AD55);
final PdfColor kReceiptSoftGold = PdfColor.fromInt(0xFFF0D99C);
final PdfColor kReceiptInk = PdfColor.fromInt(0xFF17131D);
final PdfColor kReceiptMuted = PdfColor.fromInt(0xFF6B6480);
final PdfColor kReceiptLine = PdfColor.fromInt(0xFFE3DCEE);

/// Builds the Payment Receipt document.
Future<Uint8List> buildPaymentReceiptPdf(PaymentReceipt receipt) async {
  final currency = receipt.currency.isEmpty ? 'NGN' : receipt.currency;
  final exponent = minorUnitExponent(currency);
  final payment = receipt.payment;

  final document = pw.Document(
    title: 'Payment Receipt',
    author: 'GOKEYA',
    creator: 'GOKEYA',
    subject: 'Payment Receipt ${receipt.publicReference}',
  );

  document.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.fromLTRB(32, 28, 32, 28),
      footer: (context) => pw.Container(
        alignment: pw.Alignment.centerLeft,
        margin: const pw.EdgeInsets.only(top: 12),
        child: pw.Text(
          'Payment Receipt · GOKEYA · Technology That Moves You Forward · '
          'Page ${context.pageNumber} of ${context.pagesCount}',
          style: pw.TextStyle(
            fontSize: 8,
            color: kReceiptMuted,
          ),
        ),
      ),
      build: (context) => [
        _header(receipt),
        pw.SizedBox(height: 18),
        _details(receipt, currency, exponent),
        pw.SizedBox(height: 18),
        ..._stores(receipt, currency, exponent),
        pw.SizedBox(height: 18),
        _totals(receipt, currency, exponent),
        if (payment != null) ...[
          pw.SizedBox(height: 18),
          _paymentDetails(payment, currency, exponent),
        ],
        if (receipt.refunds.isNotEmpty) ...[
          pw.SizedBox(height: 18),
          _refunds(receipt, currency, exponent),
        ],
        pw.SizedBox(height: 18),
        _footerNote(),
      ],
    ),
  );

  return document.save();
}

pw.Widget _header(PaymentReceipt receipt) => pw.Container(
      width: double.infinity,
      padding: const pw.EdgeInsets.all(20),
      decoration: pw.BoxDecoration(
        color: kReceiptDeep,
        borderRadius: pw.BorderRadius.circular(10),
      ),
      child: pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text(
            'GOKEYA',
            style: pw.TextStyle(
              fontSize: 13,
              fontWeight: pw.FontWeight.bold,
              color: kReceiptGold,
              letterSpacing: 3,
            ),
          ),
          pw.SizedBox(height: 8),
          pw.Text(
            'Payment Receipt',
            style: pw.TextStyle(
              fontSize: 24,
              fontWeight: pw.FontWeight.bold,
              color: PdfColors.white,
            ),
          ),
          pw.SizedBox(height: 6),
          pw.Text(
            'Order ${_pdfText(receipt.publicReference)}',
            style: pw.TextStyle(fontSize: 10, color: kReceiptSoftGold),
          ),
        ],
      ),
    );

pw.Widget _details(
  PaymentReceipt receipt,
  String currency,
  int exponent,
) {
  final rows = <List<String>>[
    ['Receipt number', _receiptNumber(receipt)],
    ['Date', _date(receipt.createdAt)],
    ['Customer', _pdfText(receipt.customerName)],
    ['Email', _pdfText(receipt.customerEmail)],
    [
      'Fulfilment',
      receipt.fulfilmentMethod.isEmpty
          ? 'Not available'
          : _pdfText(receipt.fulfilmentMethod),
    ],
    if (receipt.houseAddress.isNotEmpty || receipt.state.isNotEmpty)
      [
        'Delivery address',
        _pdfText(
          [
            receipt.houseAddress,
            receipt.lga,
            receipt.state,
          ].where((part) => part.isNotEmpty).join(', '),
        ),
      ],
    ['Order status', _pdfText(receipt.orderStatus)],
    ['Currency', currency],
  ];

  return pw.Container(
    width: double.infinity,
    padding: const pw.EdgeInsets.all(14),
    decoration: pw.BoxDecoration(
      color: PdfColors.white,
      borderRadius: pw.BorderRadius.circular(10),
      border: pw.Border.all(color: kReceiptLine),
    ),
    child: pw.Column(
      crossAxisAlignment: pw.CrossAxisAlignment.start,
      children: [
        pw.Text(
          'Receipt details',
          style: pw.TextStyle(
            fontSize: 12,
            fontWeight: pw.FontWeight.bold,
            color: kReceiptRoyal,
          ),
        ),
        pw.SizedBox(height: 8),
        ...rows.map(
          (row) => pw.Padding(
            padding: const pw.EdgeInsets.symmetric(vertical: 2),
            child: pw.Row(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.SizedBox(
                  width: 120,
                  child: pw.Text(
                    row[0],
                    style: pw.TextStyle(fontSize: 9, color: kReceiptMuted),
                  ),
                ),
                pw.Expanded(
                  child: pw.Text(
                    row[1].isEmpty ? 'Not available' : row[1],
                    style: pw.TextStyle(fontSize: 9, color: kReceiptInk),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    ),
  );
}

List<pw.Widget> _stores(
  PaymentReceipt receipt,
  String currency,
  int exponent,
) {
  final widgets = <pw.Widget>[];

  for (final merchant in receipt.merchants) {
    final items = receipt.itemsFor(merchant.orderMerchantId);
    widgets.add(
      pw.Container(
        width: double.infinity,
        margin: const pw.EdgeInsets.only(bottom: 10),
        padding: const pw.EdgeInsets.all(14),
        decoration: pw.BoxDecoration(
          color: PdfColors.white,
          borderRadius: pw.BorderRadius.circular(10),
          border: pw.Border.all(color: kReceiptLine),
        ),
        child: pw.Column(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Row(
              mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
              children: [
                pw.Text(
                  _pdfText(
                    merchant.storeName.isEmpty
                        ? 'GOKEYA store'
                        : merchant.storeName,
                  ),
                  style: pw.TextStyle(
                    fontSize: 12,
                    fontWeight: pw.FontWeight.bold,
                    color: kReceiptRoyal,
                  ),
                ),
                pw.Text(
                  _pdfText(merchant.status),
                  style: pw.TextStyle(fontSize: 9, color: kReceiptMuted),
                ),
              ],
            ),
            pw.SizedBox(height: 8),
            ...items.map(
              (item) => pw.Padding(
                padding: const pw.EdgeInsets.symmetric(vertical: 2),
                child: pw.Row(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Expanded(
                      child: pw.Text(
                        '${item.quantity} × ${_pdfText(item.productName)}'
                        '${item.variantName.isEmpty ? '' : ' (${_pdfText(item.variantName)})'}',
                        style: pw.TextStyle(fontSize: 9, color: kReceiptInk),
                      ),
                    ),
                    pw.SizedBox(width: 8),
                    pw.Text(
                      formatMoneyWithCode(
                        item.lineTotalKobo,
                        currency: currency,
                        exponent: exponent,
                      ),
                      style: pw.TextStyle(fontSize: 9, color: kReceiptInk),
                    ),
                  ],
                ),
              ),
            ),
            if (items.isEmpty)
              pw.Text(
                'No item details were returned for this store.',
                style: pw.TextStyle(fontSize: 9, color: kReceiptMuted),
              ),
            pw.SizedBox(height: 8),
            pw.Divider(color: kReceiptLine, height: 1),
            pw.SizedBox(height: 6),
            _storeRow('Subtotal', merchant.subtotalKobo, currency, exponent),
            if (merchant.discountKobo > 0)
              _storeRow('Discount', -merchant.discountKobo, currency, exponent),
            _storeRow(
              'Delivery',
              merchant.deliveryFeeKobo,
              currency,
              exponent,
            ),
            _storeRow('Store total', merchant.totalKobo, currency, exponent),
          ],
        ),
      ),
    );
  }

  // Items the backend returned without a store are still shown.
  final grouped = receipt.merchants
      .map((merchant) => merchant.orderMerchantId)
      .toSet();
  final loose = receipt.items
      .where((item) => !grouped.contains(item.orderMerchantId))
      .toList();
  if (loose.isNotEmpty) {
    widgets.add(
      pw.Container(
        width: double.infinity,
        margin: const pw.EdgeInsets.only(bottom: 10),
        padding: const pw.EdgeInsets.all(14),
        decoration: pw.BoxDecoration(
          color: PdfColors.white,
          borderRadius: pw.BorderRadius.circular(10),
          border: pw.Border.all(color: kReceiptLine),
        ),
        child: pw.Column(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Text(
              'Items',
              style: pw.TextStyle(
                fontSize: 12,
                fontWeight: pw.FontWeight.bold,
                color: kReceiptRoyal,
              ),
            ),
            pw.SizedBox(height: 8),
            ...loose.map(
              (item) => pw.Padding(
                padding: const pw.EdgeInsets.symmetric(vertical: 2),
                child: pw.Row(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Expanded(
                      child: pw.Text(
                        '${item.quantity} × ${_pdfText(item.productName)}',
                        style: pw.TextStyle(fontSize: 9, color: kReceiptInk),
                      ),
                    ),
                    pw.SizedBox(width: 8),
                    pw.Text(
                      formatMoneyWithCode(
                        item.lineTotalKobo,
                        currency: currency,
                        exponent: exponent,
                      ),
                      style: pw.TextStyle(fontSize: 9, color: kReceiptInk),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  return widgets;
}

pw.Widget _storeRow(
  String label,
  int amountKobo,
  String currency,
  int exponent,
) =>
    pw.Padding(
      padding: const pw.EdgeInsets.symmetric(vertical: 1),
      child: pw.Row(
        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
        children: [
          pw.Text(
            label,
            style: pw.TextStyle(fontSize: 9, color: kReceiptMuted),
          ),
          pw.Text(
            formatMoneyWithCode(
              amountKobo,
              currency: currency,
              exponent: exponent,
            ),
            style: pw.TextStyle(fontSize: 9, color: kReceiptInk),
          ),
        ],
      ),
    );

pw.Widget _totals(
  PaymentReceipt receipt,
  String currency,
  int exponent,
) =>
    pw.Container(
      width: double.infinity,
      padding: const pw.EdgeInsets.all(14),
      decoration: pw.BoxDecoration(
        color: kReceiptRoyal,
        borderRadius: pw.BorderRadius.circular(10),
      ),
      child: pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text(
            'Payment summary',
            style: pw.TextStyle(
              fontSize: 12,
              fontWeight: pw.FontWeight.bold,
              color: kReceiptSoftGold,
            ),
          ),
          pw.SizedBox(height: 8),
          _totalRow('Subtotal', receipt.subtotalKobo, currency, exponent),
          if (receipt.couponDiscountKobo > 0)
            _totalRow(
              'Voucher discount',
              -receipt.couponDiscountKobo,
              currency,
              exponent,
            ),
          if (receipt.referralDiscountKobo > 0)
            _totalRow(
              'Referral discount',
              -receipt.referralDiscountKobo,
              currency,
              exponent,
            ),
          _totalRow('Delivery', receipt.deliveryFeeKobo, currency, exponent),
          pw.SizedBox(height: 6),
          pw.Divider(color: PdfColors.white24, height: 1),
          pw.SizedBox(height: 6),
          pw.Row(
            mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
            children: [
              pw.Text(
                'Total paid',
                style: pw.TextStyle(
                  fontSize: 12,
                  fontWeight: pw.FontWeight.bold,
                  color: PdfColors.white,
                ),
              ),
              pw.Text(
                formatMoneyWithCode(
                  receipt.totalKobo,
                  currency: currency,
                  exponent: exponent,
                ),
                style: pw.TextStyle(
                  fontSize: 12,
                  fontWeight: pw.FontWeight.bold,
                  color: kReceiptGold,
                ),
              ),
            ],
          ),
        ],
      ),
    );

pw.Widget _totalRow(
  String label,
  int amountKobo,
  String currency,
  int exponent,
) =>
    pw.Padding(
      padding: const pw.EdgeInsets.symmetric(vertical: 1),
      child: pw.Row(
        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
        children: [
          pw.Text(
            label,
            style: pw.TextStyle(fontSize: 9, color: kReceiptSoftGold),
          ),
          pw.Text(
            formatMoneyWithCode(
              amountKobo,
              currency: currency,
              exponent: exponent,
            ),
            style: pw.TextStyle(fontSize: 9, color: PdfColors.white),
          ),
        ],
      ),
    );

pw.Widget _paymentDetails(
  PaymentRecord payment,
  String currency,
  int exponent,
) =>
    pw.Container(
      width: double.infinity,
      padding: const pw.EdgeInsets.all(14),
      decoration: pw.BoxDecoration(
        color: PdfColors.white,
        borderRadius: pw.BorderRadius.circular(10),
        border: pw.Border.all(color: kReceiptLine),
      ),
      child: pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text(
            'Payment',
            style: pw.TextStyle(
              fontSize: 12,
              fontWeight: pw.FontWeight.bold,
              color: kReceiptRoyal,
            ),
          ),
          pw.SizedBox(height: 8),
          _detailRow('Provider', _pdfText(payment.provider)),
          _detailRow('Provider reference', _maskReference(payment.providerReference)),
          _detailRow('Status', _pdfText(payment.status)),
          _detailRow(
            'Amount',
            formatMoneyWithCode(
              payment.amountKobo,
              currency: currency,
              exponent: exponent,
            ),
          ),
          _detailRow('Provider fee', formatMoneyWithCode(
            payment.providerFeeKobo,
            currency: currency,
            exponent: exponent,
          )),
          _detailRow('Paid at', _date(payment.paidAt)),
        ],
      ),
    );

pw.Widget _detailRow(String label, String value) => pw.Padding(
      padding: const pw.EdgeInsets.symmetric(vertical: 2),
      child: pw.Row(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.SizedBox(
            width: 120,
            child: pw.Text(
              label,
              style: pw.TextStyle(fontSize: 9, color: kReceiptMuted),
            ),
          ),
          pw.Expanded(
            child: pw.Text(
              value.isEmpty ? 'Not available' : value,
              style: pw.TextStyle(fontSize: 9, color: kReceiptInk),
            ),
          ),
        ],
      ),
    );

pw.Widget _refunds(
  PaymentReceipt receipt,
  String currency,
  int exponent,
) =>
    pw.Container(
      width: double.infinity,
      padding: const pw.EdgeInsets.all(14),
      decoration: pw.BoxDecoration(
        color: PdfColors.white,
        borderRadius: pw.BorderRadius.circular(10),
        border: pw.Border.all(color: kReceiptLine),
      ),
      child: pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text(
            'Refunds',
            style: pw.TextStyle(
              fontSize: 12,
              fontWeight: pw.FontWeight.bold,
              color: kReceiptRoyal,
            ),
          ),
          pw.SizedBox(height: 8),
          ...receipt.refunds.map(
            (refund) => pw.Padding(
              padding: const pw.EdgeInsets.symmetric(vertical: 2),
              child: pw.Row(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Expanded(
                    child: pw.Text(
                      [
                        _pdfText(refund.status),
                        if (refund.reason.isNotEmpty) _pdfText(refund.reason),
                      ].join(' · '),
                      style: pw.TextStyle(fontSize: 9, color: kReceiptInk),
                    ),
                  ),
                  pw.SizedBox(width: 8),
                  pw.Text(
                    formatMoneyWithCode(
                      refund.amountKobo,
                      currency: currency,
                      exponent: exponent,
                    ),
                    style: pw.TextStyle(fontSize: 9, color: kReceiptInk),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );

pw.Widget _footerNote() => pw.Container(
      width: double.infinity,
      padding: const pw.EdgeInsets.all(12),
      decoration: pw.BoxDecoration(
        color: kReceiptSoftGold,
        borderRadius: pw.BorderRadius.circular(8),
      ),
      child: pw.Text(
        'This Payment Receipt is issued from the payment record GOKEYA verified '
        'with the payment provider. Card numbers and raw provider payloads are '
        'never shown.',
        style: pw.TextStyle(fontSize: 8, color: kReceiptDeep),
      ),
    );

String _receiptNumber(PaymentReceipt receipt) {
  final number = receipt.payment?.receiptNumber ?? '';
  if (number.isNotEmpty) return _pdfText(number);
  if (receipt.publicReference.isEmpty) return 'Not available';
  return 'PAX-${_pdfText(receipt.publicReference)}';
}

/// Hides all but the last four characters of a provider reference.
String _maskReference(String reference) {
  final value = reference.trim();
  if (value.isEmpty) return 'Not available';
  if (value.length <= 4) return '*' * value.length;
  return '${'*' * (value.length - 4)}${value.substring(value.length - 4)}';
}

String _date(DateTime? value) {
  if (value == null) return 'Not available';
  final local = value.toLocal();
  return '${local.day.toString().padLeft(2, '0')}/'
      '${local.month.toString().padLeft(2, '0')}/'
      '${local.year.toString().padLeft(4, '0')}';
}

/// Keeps only characters the built-in PDF fonts can print.
String _pdfText(String value) {
  final buffer = StringBuffer();
  for (final rune in value.runes) {
    buffer.write(rune <= 0xFF ? String.fromCharCode(rune) : '?');
  }
  return buffer.toString();
}
