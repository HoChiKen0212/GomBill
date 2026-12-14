variable "project_id" {
  description = "gombill-dev hoặc gombill-prod"
  type        = string
}

variable "env" {
  description = "dev | prod"
  type        = string
  validation {
    condition     = contains(["dev", "prod"], var.env)
    error_message = "env phải là dev hoặc prod."
  }
}

variable "region" {
  description = "Gần người dùng Việt Nam nhất (BE-01 mục 7)"
  type        = string
  default     = "asia-southeast1"
}

variable "image_tag" {
  description = "Tag image trong Artifact Registry (thường là git SHA)"
  type        = string
  default     = "latest"
}

variable "public_app_url" {
  description = "Tên miền deep link"
  type        = string
  default     = "https://gombill.app"
}
