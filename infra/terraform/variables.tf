variable "environment" {
  type        = string
  description = "staging | prod"
}

variable "region" {
  type    = string
  default = "eu-central-1"
}

variable "project" {
  type    = string
  default = "omran"
}

variable "vpc_cidr" {
  type    = string
  default = "10.10.0.0/16"
}

variable "eks_version" {
  type    = string
  default = "1.31"
}

variable "node_group" {
  type = object({
    min_size     = number
    max_size     = number
    desired_size = number
    instance_types = list(string)
  })
  default = {
    min_size       = 2
    max_size       = 8
    desired_size   = 2
    instance_types = ["m6i.large"]
  }
}

variable "karpenter_enabled" {
  type    = bool
  default = true
}

variable "rds_instance_class" {
  type    = string
  default = "db.t4g.medium"
}

variable "redis_node_type" {
  type    = string
  default = "cache.t4g.small"
}

variable "msk_broker_instance" {
  type    = string
  default = "kafka.m7g.large"
}

variable "msk_broker_count" {
  type    = number
  default = 3
}

variable "opensearch_enabled" {
  type    = bool
  default = false
}

variable "opensearch_instance_type" {
  type    = string
  default = "t3.small.search"
}

variable "tags" {
  type    = map(string)
  default = {}
}
