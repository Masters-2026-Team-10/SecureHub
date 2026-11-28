{{- define "securehub.labels" -}}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/part-of: securehub
app.kubernetes.io/managed-by: Helm
{{- end -}}

{{- define "securehub.selector" -}}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/part-of: securehub
{{- end -}}

{{/* Full image reference; fails the render if the tag was not provided. */}}
{{- define "securehub.image" -}}
{{- $image := index .root.Values.images .key -}}
{{- printf "%s/%s:%s" (required "images.registry is required" .root.Values.images.registry) $image.repository (required (printf "images.%s.tag is required" .key) $image.tag) -}}
{{- end -}}

{{- define "securehub.restartAnnotations" -}}
checksum/config: {{ include (print .Template.BasePath "/configmap.yaml") . | sha256sum }}
checksum/secrets: {{ .Values.secretsChecksum | quote }}
{{- end -}}

{{- define "securehub.containerSecurity" -}}
allowPrivilegeEscalation: false
capabilities:
  drop: [ALL]
{{- end -}}

{{- define "securehub.podSecurity" -}}
runAsNonRoot: true
runAsUser: 65532
runAsGroup: 65532
seccompProfile: {type: RuntimeDefault}
{{- end -}}
