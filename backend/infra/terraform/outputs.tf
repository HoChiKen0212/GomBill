output "gateway_hostname" {
  description = "Hostname mặc định của Cloud API Gateway — trỏ api.gombill.app về đây"
  value       = google_api_gateway_gateway.gateway.default_hostname
}

output "service_urls" {
  value = { for k, s in google_cloud_run_v2_service.service : k => s.uri }
}
