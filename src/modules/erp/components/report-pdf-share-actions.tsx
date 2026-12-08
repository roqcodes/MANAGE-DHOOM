"use client";

import { Check, Download, Loader2 } from "lucide-react";

import {
  asyncActionCheckClass,
  asyncActionSuccessClass,
  isUserAbort,
  useAsyncActionFeedback,
} from "@/components/ui/async-action-feedback";
import { Button } from "@/components/ui/button";
import { useAdminAlert } from "@/modules/admin/components/admin-alert-provider";
import { sharePdfViaWhatsApp } from "@/modules/erp/lib/erp-report-pdf-share.client";
import { WhatsAppToolbarIcon } from "@/modules/erp/components/whatsapp-toolbar-icon";
import { cn } from "@/lib/utils";

export function ReportPdfShareActions({
  disabled,
  phone,
  partyName,
  periodLabel,
  documentLabel,
  downloadLabel,
  whatsAppRequiresPhone = false,
  onBuildPdf,
}: {
  disabled?: boolean;
  phone?: string | null;
  partyName?: string;
  periodLabel: string;
  documentLabel: string;
  downloadLabel: string;
  /** When true, WhatsApp button disabled without phone (customer/vendor profile). */
  whatsAppRequiresPhone?: boolean;
  onBuildPdf: () => Promise<{ blob: Blob; filename: string }>;
}) {
  const { showError } = useAdminAlert();
  const downloadFeedback = useAsyncActionFeedback();
  const whatsappFeedback = useAsyncActionFeedback();

  const actionsDisabled =
    disabled || downloadFeedback.isLoading || whatsappFeedback.isLoading;

  const whatsAppBlocked =
    whatsAppRequiresPhone && !phone?.trim();

  async function handleDownload() {
    try {
      await downloadFeedback.run(async () => {
        const { blob, filename } = await onBuildPdf();
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = filename;
        anchor.click();
        URL.revokeObjectURL(url);
      });
    } catch (error) {
      showError(error instanceof Error ? error.message : "Could not download PDF.");
    }
  }

  async function handleWhatsApp() {
    if (whatsAppRequiresPhone && !phone?.trim()) {
      showError("Add a phone number on this contact to share on WhatsApp.");
      return;
    }
    try {
      await whatsappFeedback.run(async () => {
        const { blob, filename } = await onBuildPdf();
        await sharePdfViaWhatsApp({
          partyName,
          phone,
          periodLabel,
          documentLabel,
          pdfBlob: blob,
          filename,
        });
      });
    } catch (error) {
      if (isUserAbort(error)) return;
      showError(error instanceof Error ? error.message : "Could not share on WhatsApp.");
    }
  }

  return (
    <div className="grid w-full grid-cols-2 gap-2 max-sm:[&_button]:w-full sm:flex sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end sm:[&_button]:w-auto">
      <Button
        type="button"
        variant="outline"
        size="page"
        className={cn("rounded-full", downloadFeedback.isSuccess && asyncActionSuccessClass)}
        disabled={actionsDisabled}
        onClick={() => void handleDownload()}
      >
        {downloadFeedback.isLoading ? (
          <Loader2 className="animate-spin" data-icon="inline-start" />
        ) : downloadFeedback.isSuccess ? (
          <Check className={asyncActionCheckClass} data-icon="inline-start" />
        ) : (
          <Download data-icon="inline-start" />
        )}
        {downloadLabel}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="page"
        className={cn("rounded-full", whatsappFeedback.isSuccess && asyncActionSuccessClass)}
        disabled={actionsDisabled || whatsAppBlocked}
        onClick={() => void handleWhatsApp()}
        title={
          whatsAppBlocked
            ? "Contact needs a phone number"
            : `Share ${documentLabel} on WhatsApp`
        }
      >
        {whatsappFeedback.isLoading ? (
          <Loader2 className="animate-spin" data-icon="inline-start" />
        ) : whatsappFeedback.isSuccess ? (
          <Check className={asyncActionCheckClass} data-icon="inline-start" />
        ) : (
          <WhatsAppToolbarIcon className="size-4" data-icon="inline-start" />
        )}
        Share on WhatsApp
      </Button>
    </div>
  );
}