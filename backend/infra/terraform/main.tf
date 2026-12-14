# GomBill — hạ tầng GCP (BE-01 mục 7). Khung ban đầu, CHƯA apply lần nào:
# kiểm tra `terraform plan` trên gombill-dev trước khi dùng cho prod.

terraform {
  required_version = ">= 1.9"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 6.0"
    }
  }
  # backend "gcs" { bucket = "gombill-tfstate"; prefix = "env" }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

provider "google-beta" {
  project = var.project_id
  region  = var.region
}

locals {
  services = ["identity", "group", "expense", "ledger", "notification"]

  # Ma trận phát/nhận — khớp SUBSCRIPTIONS trong backend/packages/contracts/src/events.ts
  subscriptions = {
    group        = ["identity", "ledger"]
    expense      = ["group"]
    ledger       = ["identity", "group", "expense"]
    notification = ["identity", "group", "expense", "ledger"]
  }
  subscription_pairs = flatten([
    for consumer, producers in local.subscriptions : [
      for producer in producers : { consumer = consumer, producer = producer }
    ]
  ])
}

# ---------- Firestore: mỗi service một named database (ADR-03) ----------
resource "google_firestore_database" "service" {
  for_each                = toset(local.services)
  name                    = "${each.key}-db"
  location_id             = var.region
  type                    = "FIRESTORE_NATIVE"
  delete_protection_state = var.env == "prod" ? "DELETE_PROTECTION_ENABLED" : "DELETE_PROTECTION_DISABLED"
}

# ---------- Service account: mỗi service một SA, chỉ có quyền trên database của mình ----------
resource "google_service_account" "service" {
  for_each     = toset(local.services)
  account_id   = "${each.key}-svc"
  display_name = "GomBill ${each.key}-service"
}

resource "google_project_iam_member" "datastore_user" {
  for_each = toset(local.services)
  project  = var.project_id
  role     = "roles/datastore.user"
  member   = "serviceAccount:${google_service_account.service[each.key].email}"
  condition {
    title      = "only-${each.key}-db"
    expression = "resource.name.startsWith(\"projects/${var.project_id}/databases/${each.key}-db\")"
  }
}

# Ký signed URL (expense: ảnh hóa đơn, identity: avatar) — cần signBlob trên chính SA
resource "google_service_account_iam_member" "self_token_creator" {
  for_each           = toset(["identity", "expense"])
  service_account_id = google_service_account.service[each.key].name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${google_service_account.service[each.key].email}"
}

resource "google_service_account" "invoker" {
  account_id   = "gombill-invoker"
  display_name = "Pub/Sub push + Cloud Scheduler → Cloud Run (OIDC)"
}

resource "google_service_account" "gateway" {
  account_id   = "gombill-gateway"
  display_name = "Cloud API Gateway → Cloud Run"
}

# ---------- Pub/Sub: 1 topic / service, DLQ sau 5 lần ----------
resource "google_pubsub_topic" "events" {
  for_each = toset(local.services)
  name     = "${each.key}.events"
}

resource "google_pubsub_topic" "dlq" {
  for_each = toset(local.services)
  name     = "${each.key}.dlq"
}

resource "google_pubsub_subscription" "push" {
  for_each                = { for p in local.subscription_pairs : "${p.consumer}-from-${p.producer}" => p }
  name                    = each.key
  topic                   = google_pubsub_topic.events[each.value.producer].id
  enable_message_ordering = true
  ack_deadline_seconds    = 60

  push_config {
    push_endpoint = "${google_cloud_run_v2_service.service[each.value.consumer].uri}/internal/events"
    oidc_token {
      service_account_email = google_service_account.invoker.email
      audience              = google_cloud_run_v2_service.service[each.value.consumer].uri
    }
  }

  dead_letter_policy {
    dead_letter_topic     = google_pubsub_topic.dlq[each.value.consumer].id
    max_delivery_attempts = 5
  }

  retry_policy {
    minimum_backoff = "10s"
    maximum_backoff = "600s"
  }
}

# ---------- Cloud Run: mỗi service 1 container, chỉ nhận request có IAM ----------
resource "google_cloud_run_v2_service" "service" {
  for_each = toset(local.services)
  name     = "${each.key}-service"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.service[each.key].email
    scaling {
      min_instance_count = var.env == "prod" && contains(["ledger", "expense"], each.key) ? 1 : 0
      max_instance_count = 10
    }
    containers {
      image = "${var.region}-docker.pkg.dev/${var.project_id}/gombill/${each.key}-service:${var.image_tag}"
      env {
        name  = "APP_ENV"
        value = var.env
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.project_id
      }
      env {
        name  = "FIRESTORE_DATABASE_ID"
        value = "${each.key}-db"
      }
      env {
        name  = "INTERNAL_ALLOWED_INVOKERS"
        value = google_service_account.invoker.email
      }
      env {
        name  = "STORAGE_BUCKET"
        value = google_storage_bucket.private.name
      }
      env {
        name  = "PUBLIC_APP_URL"
        value = var.public_app_url
      }
      # INTERNAL_AUTH_AUDIENCE = URL của chính service: đặt sau lần deploy đầu (vòng phụ thuộc uri).
      # Secret: PAYMENT_TOKEN_SECRET (ledger), EXPO_ACCESS_TOKEN (notification) — gắn bằng value_source.secret_key_ref.
    }
  }
}

resource "google_cloud_run_v2_service_iam_member" "invoker" {
  for_each = toset(local.services)
  name     = google_cloud_run_v2_service.service[each.key].name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.invoker.email}"
}

resource "google_cloud_run_v2_service_iam_member" "gateway" {
  for_each = toset(local.services)
  name     = google_cloud_run_v2_service.service[each.key].name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.gateway.email}"
}

# ---------- Storage: ảnh hóa đơn & avatar (private) ----------
resource "google_storage_bucket" "private" {
  name                        = "${var.project_id}-private"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
}

resource "google_storage_bucket_iam_member" "object_admin" {
  for_each = toset(["identity", "expense"])
  bucket   = google_storage_bucket.private.name
  role     = "roles/storage.objectAdmin"
  member   = "serviceAccount:${google_service_account.service[each.key].email}"
}

# ---------- Secret Manager ----------
resource "google_secret_manager_secret" "secret" {
  for_each  = toset(["payment-token-secret", "expo-access-token"])
  secret_id = each.key
  replication {
    auto {}
  }
}

# ---------- Cloud Scheduler (OIDC) ----------
resource "google_cloud_scheduler_job" "auto_reminders" {
  name      = "auto-reminders"
  schedule  = "0 9 * * *"
  time_zone = "Asia/Ho_Chi_Minh"
  http_target {
    http_method = "POST"
    uri         = "${google_cloud_run_v2_service.service["notification"].uri}/internal/jobs/auto-reminders"
    oidc_token {
      service_account_email = google_service_account.invoker.email
      audience              = google_cloud_run_v2_service.service["notification"].uri
    }
  }
}

resource "google_cloud_scheduler_job" "reconcile" {
  name      = "ledger-reconcile"
  schedule  = "30 2 * * *"
  time_zone = "Asia/Ho_Chi_Minh"
  http_target {
    http_method = "POST"
    uri         = "${google_cloud_run_v2_service.service["ledger"].uri}/internal/jobs/reconcile"
    oidc_token {
      service_account_email = google_service_account.invoker.email
      audience              = google_cloud_run_v2_service.service["ledger"].uri
    }
  }
}

# ---------- Cloud API Gateway (ADR-07) ----------
resource "google_api_gateway_api" "api" {
  provider = google-beta
  api_id   = "gombill"
}

resource "google_api_gateway_api_config" "config" {
  provider             = google-beta
  api                  = google_api_gateway_api.api.api_id
  api_config_id_prefix = "gombill-"
  openapi_documents {
    document {
      path = "api-config.yaml"
      contents = base64encode(templatefile("${path.module}/../gateway/api-config.yaml", merge(
        { project_id = var.project_id },
        { for s in local.services : "${s}_url" => google_cloud_run_v2_service.service[s].uri }
      )))
    }
  }
  gateway_config {
    backend_config {
      google_service_account = google_service_account.gateway.email
    }
  }
  lifecycle {
    create_before_destroy = true
  }
}

resource "google_api_gateway_gateway" "gateway" {
  provider   = google-beta
  gateway_id = "gombill-gateway"
  api_config = google_api_gateway_api_config.config.id
  region     = var.region
}
