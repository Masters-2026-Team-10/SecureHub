{{- define "securehub-data.labels" -}}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/part-of: securehub
app.kubernetes.io/managed-by: Helm
{{- end -}}

{{- define "securehub-data.selector" -}}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/part-of: securehub
{{- end -}}

{{- define "securehub-data.containerSecurity" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities:
  drop: [ALL]
{{- end -}}
